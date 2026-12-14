const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { before, after, describe, test } = require("node:test");
const express = require("express");
const mongoose = require("mongoose");
const { readFileSync } = require("node:fs");
const config = require("../config/config");
const router = require("../routes/user/ProductRoutes");
const { errorHandler } = require("../middilewares/errorHandler");
const Product = require("../models/Product");
const { Category, Subcategory } = require("../models/Category");
const { activeIndices, documentsFor, rebuildCatalog } = require("../src/elasticsearch/catalogIndex");
const { getClient, closeClient } = require("../src/elasticsearch/client");
const { suggestionQuery } = require("../src/elasticsearch/search");
const { captureCatalogResumeToken } = require("../src/elasticsearch/catalogChanges");
const { syncBatch, affectsSearch } = require("../src/elasticsearch/catalogSync");

test("catalog documents expose only search fields and use stable base and variant IDs", () => {
  const product = {
    _id: "p", name: "Runner", visible: true, brand: "Nexora", color: "white", sku: "RUN-B",
    stock: 44, price: 10, description: "private-to-index", category: "c", subCategory: "s",
    images: ["https://images.example/runner.jpg"],
    variants: [{ _id: "v", sku: "RUN-RED", color: "red", price: 20, public_ids: ["private"] }],
  };
  const documents = documentsFor("product", product);
  assert.deepEqual(documents.map(doc => doc.id), ["product:p:base", "product:p:v"]);
  assert.equal(documents[1].source.sku, "run-red");
  assert.match(documents[1].source.autocomplete, /Runner.*red/);
  assert.doesNotMatch(JSON.stringify(documents), /private|stock|price/);
  assert.deepEqual(documentsFor("product", { ...product, visible: false }), []);
  assert.equal(documentsFor("product", { ...product, variants: [] }).length, 1);
  assert.equal(documentsFor("subcategory", { _id: "s", category: "c", name: "Running", isVisible: true })[0].source.categoryId, "c");
});

test("search config combines exact SKU and prefix ranking with product collapse", () => {
  const query = suggestionQuery("RUN-001");
  assert.equal(query.query.bool.should[0].constant_score.filter.term.sku, "run-001");
  assert.equal(query.query.bool.should[2].multi_match.type, "bool_prefix");
  assert.equal(query.collapse.field, "groupId");
});

test("catalog sync ignores live stock changes but indexes variant edits and removals", () => {
  const update = (updatedFields, removedFields = [], truncatedArrays = []) =>
    ({ operationType: "update", updateDescription: { updatedFields, removedFields, truncatedArrays } });
  assert.equal(affectsSearch(update({ "variants.0.stock": 1, updatedAt: new Date() }), "product"), false);
  assert.equal(affectsSearch(update({ "variants.0.sku": "RED" }), "product"), true);
  assert.equal(affectsSearch(update({}, [], [{ field: "variants", newSize: 0 }]), "product"), true);
  assert.equal(affectsSearch(update({}, ["variants.0"]), "product"), true);
  assert.equal(affectsSearch(update({ isVisible: false }), "category"), true);
});

test("captures the initial change-stream token even without a catalog event", async () => {
  const token = { _data: "fixture-token" };
  let closed = false;
  const db = {
    watch(pipeline) {
      assert.ok(pipeline[0].$match["ns.coll"].$in.includes("products"));
      return {
        async tryNext() { this.resumeToken = token; return null; },
        async close() { closed = true; },
      };
    },
  };
  assert.deepEqual(await captureCatalogResumeToken(db), token);
  assert.equal(closed, true);
});

test("reports missing change-stream permissions without exposing provider details", async () => {
  const db = {
    watch() {
      return {
        async tryNext() { throw Object.assign(new Error("private provider details"), { code: 13 }); },
        async close() {},
      };
    },
  };
  await assert.rejects(captureCatalogResumeToken(db), {
    name: "CatalogIndexError",
    message: "MongoDB user lacks permission to watch database changes",
  });
});

test("public endpoint validates input and safely reports Elasticsearch outages", async () => {
  const app = express();
  app.use("/api/users", router);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/users/catalog/suggestions`;
  const original = { ...config.elasticsearch };
  try {
    for (const query of ["", "?q=a", "?q=shoe&limit=11", "?q=shoe&other=one", "?q=sne&q=shoes"]) {
      assert.equal((await fetch(base + query)).status, 400);
    }
    Object.assign(config.elasticsearch, { url: "http://127.0.0.1:1", apiKey: undefined, username: undefined, password: undefined, caPath: undefined });
    const response = await fetch(base + "?q=running");
    assert.equal(response.status, 503);
    const { success, error, timestamp } = await response.json();
    assert.ok(Date.parse(timestamp));
    assert.deepEqual({ success, error }, {
      success: false,
      error: { statusCode: 503, code: "SERVICE_UNAVAILABLE", message: "Service temporarily unavailable" },
    });
  } finally {
    Object.assign(config.elasticsearch, original);
    await closeClient();
    await new Promise(resolve => server.close(resolve));
  }
});

describe("catalog search with isolated Elasticsearch and MongoDB", {
  skip: !process.env.CATALOG_TEST_FIXTURE_DIR,
}, () => {
  let elastic;
  let server;
  let base;
  let index;
  let category;
  let subcategory;
  let runner;
  let other;
  const db = () => mongoose.connection.db;

  before(async () => {
    const fixture = process.env.CATALOG_TEST_FIXTURE_DIR;
    config.elasticsearch.url = "https://127.0.0.1:28751";
    config.elasticsearch.username = "elastic";
    config.elasticsearch.password = readFileSync(`${fixture}/password`, "utf8").trim();
    config.elasticsearch.apiKey = undefined;
    config.elasticsearch.caPath = `${fixture}/config/ca.crt`;
    elastic = getClient();
    await mongoose.connect("mongodb://127.0.0.1:28753", {
      dbName: `nexora_catalog_test_${randomUUID().replaceAll("-", "")}`,
      serverSelectionTimeoutMS: 8000,
    });
    category = await Category.create({ name: "Footwear" });
    subcategory = await Subcategory.create({ name: "Running Shoes", category: category.id });
    runner = await Product.create({
      name: "Cloud Runner", brand: "Nexora", description: "Lightweight", sku: "RUN-BASE",
      stock: 2, price: 1550, category: category.id, subCategory: subcategory.id,
      variants: [{ sku: "RUN-RED-42", color: "red", stock: 3, price: 1600, size: ["42"] }],
    });
    other = await Product.create({
      name: "Run Red 42 Laces", brand: "Nexora", description: "Laces",
      stock: 4, price: 300, category: category.id, subCategory: subcategory.id,
    });
    index = await rebuildCatalog(elastic, db());

    const app = express();
    app.use("/api/users", router);
    app.use(errorHandler);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}/api/users`;
  });

  after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    try {
      if (elastic && index) await elastic.indices.delete({ index });
      if (mongoose.connection.readyState === 1) await db().dropDatabase();
    } finally {
      await closeClient();
      await mongoose.disconnect();
    }
  });

  async function suggestions(q) {
    const response = await fetch(`${base}/catalog/suggestions?${new URLSearchParams({ q })}`);
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return body.data;
  }

  test("partial text and category search return typed, deduplicated routes", async () => {
    const partial = await suggestions("cloud run");
    assert.equal(partial.filter(item => item.productId === runner.id).length, 1);
    assert.ok((await suggestions("footw")).some(item => item.kind === "category" && item.categoryId === category.id));
    assert.ok((await suggestions("running sh")).some(item =>
      item.kind === "subcategory" && item.categoryId === category.id && item.subCategoryId === subcategory.id
    ));
    assert.deepEqual(await suggestions("zzzz-not-in-catalog"), []);
  });

  test("exact SKU wins, resolves a variant and returns current price and stock", async () => {
    await Product.updateOne({ _id: runner.id }, { $set: { "variants.0.price": 1700, "variants.0.stock": 0 } });
    const [best] = await suggestions("run-red-42");
    assert.equal(best.productId, runner.id);
    assert.equal(best.variantId, runner.variants[0].id);
    assert.equal(best.price, 1700);
    assert.equal(best.inStock, false);
    assert.equal((await suggestions("run-base"))[0].variantId, null);
  });

  test("stale hits never expose hidden, deleted or orphaned catalog entries", async () => {
    await Category.updateOne({ _id: category.id }, { isVisible: false });
    assert.deepEqual(await suggestions("footw"), []);
    assert.deepEqual(await suggestions("cloud"), []);
    await Category.updateOne({ _id: category.id }, { isVisible: true });
    await Subcategory.updateOne({ _id: subcategory.id }, { isVisible: false });
    assert.deepEqual(await suggestions("running sh"), []);
    assert.deepEqual(await suggestions("cloud"), []);
    await Subcategory.updateOne({ _id: subcategory.id }, { isVisible: true });
    await Product.updateOne({ _id: runner.id }, { visible: false });
    assert.deepEqual(await suggestions("cloud"), []);
    await Product.updateOne({ _id: runner.id }, { visible: true });
    await Product.deleteOne({ _id: other.id });
    assert.deepEqual(await suggestions("laces"), []);
    await Product.updateOne({ _id: runner.id }, { $set: { variants: [] } });
    assert.equal((await suggestions("run-red-42")).some(item => item.productId === runner.id), false);
  });

  test("a failed index write leaves the checkpoint intact and can replay committed writes", { timeout: 30000 }, async () => {
    await syncBatch(elastic, db(), index);
    const checkpoint = db().collection("catalog_search_checkpoints");
    const previous = await checkpoint.findOne({ _id: index });
    await Product.updateOne({ _id: runner.id }, { name: "Trail Glider" });
    await assert.rejects(syncBatch(elastic, db(), index, {
      apply: async () => { throw new Error("fixture index outage"); },
    }), /fixture index outage/);
    assert.deepEqual(await checkpoint.findOne({ _id: index }), previous);
    await syncBatch(elastic, db(), index);
    assert.ok((await suggestions("trail gli")).some(item => item.productId === runner.id));
    assert.deepEqual(await suggestions("cloud"), []);
  });

  test("repeatable backfill switches the alias to a fresh version", async () => {
    const old = index;
    index = await rebuildCatalog(elastic, db());
    assert.notEqual(index, old);
    assert.deepEqual(await activeIndices(elastic), [index]);
    assert.ok((await suggestions("trail"))[0]);
    await elastic.indices.delete({ index: old });
  });
});
