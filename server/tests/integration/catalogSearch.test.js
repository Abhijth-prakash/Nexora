const { once } = require("node:events");
const express = require("express");
const mongoose = require("mongoose");
const { readFileSync } = require("node:fs");
const config = require("../../config/config");
const router = require("../../routes/user/ProductRoutes");
const { errorHandler } = require("../../middilewares/errorHandler");
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const { activeIndices, rebuildCatalog } = require("../../src/elasticsearch/catalogIndex");
const { getClient, closeClient } = require("../../src/elasticsearch/client");
const { syncBatch } = require("../../src/elasticsearch/catalogSync");

const { mongoFixture } = require("../setup/mongo");
const describeElastic = process.env.CATALOG_TEST_FIXTURE_DIR ? describe : describe.skip;
describeElastic("catalog search with isolated Elasticsearch and MongoDB", () => {
  mongoFixture({ replicaSet: true });
  let elastic;
  let server;
  let base;
  let index;
  let category;
  let subcategory;
  let runner;
  let other;
  const db = () => mongoose.connection.db;

  beforeAll(async () => {
    const fixture = process.env.CATALOG_TEST_FIXTURE_DIR;
    config.elasticsearch.url = "https://127.0.0.1:28751";
    config.elasticsearch.username = "elastic";
    config.elasticsearch.password = readFileSync(`${fixture}/password`, "utf8").trim();
    config.elasticsearch.apiKey = undefined;
    config.elasticsearch.caPath = `${fixture}/config/ca.crt`;
    elastic = getClient();
    const app = express();
    app.use("/api/users", router);
    app.use(errorHandler);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}/api/users`;
  });

  beforeEach(async () => {
    await Promise.all([Product.deleteMany({}), Subcategory.deleteMany({}), Category.deleteMany({})]);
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
  });

  afterEach(async () => {
    if (elastic && index) await elastic.indices.delete({ index });
    index = undefined;
  });

  afterAll(async () => {
    try {
      if (server?.listening) await new Promise(resolve => server.close(resolve));
    } finally {
      await closeClient();
    }
  });

  async function suggestions(q) {
    const response = await fetch(`${base}/catalog/suggestions?${new URLSearchParams({ q })}`);
    const body = await response.json();
    expect(response.status).toBe(200);
    return body.data;
  }

  test("partial text and category search return typed, deduplicated routes", async () => {
    const partial = await suggestions("cloud run");
    expect(partial.filter(item => item.productId === runner.id).length).toBe(1);
    expect((await suggestions("footw")).some(item => item.kind === "category" && item.categoryId === category.id)).toBeTruthy();
    expect((await suggestions("running sh")).some(item =>
      item.kind === "subcategory" && item.categoryId === category.id && item.subCategoryId === subcategory.id
    )).toBeTruthy();
    expect((await suggestions("lightweight")).map(item => item.productId)).toEqual([runner.id]);
    expect(await suggestions("zzzz-not-in-catalog")).toEqual([]);
    const listing = await fetch(`${base}/products?q=cloud+red`);
    expect(listing.status).toBe(200);
    expect((await listing.json()).data.map(item => item._id)).toEqual([runner.id]);
  });

  test("listing pages beyond the autocomplete cap include cross-field index hits", async () => {
    await Product.insertMany(Array.from({ length: 61 }, (_, i) => ({
      name: "Hiker " + i, brand: "Alpine", description: "Boot", price: 10 + i, stock: 1,
      category: category.id, subCategory: subcategory.id,
    })));
    const old = index;
    index = await rebuildCatalog(elastic, db());
    await elastic.indices.delete({ index: old });
    const response = await fetch(`${base}/products?q=hiker+alpine&sort=low&page=6&limit=12`);
    expect(response.status).toBe(200);
    expect((await response.json()).data.map(item => item.name)).toEqual(["Hiker 60"]);
  }, 30000);

  test("exact SKU wins, resolves a variant and returns current price and stock", async () => {
    await Product.updateOne({ _id: runner.id }, { $set: { "variants.0.price": 1700, "variants.0.stock": 0 } });
    const [best] = await suggestions("run-red-42");
    expect(best.productId).toBe(runner.id);
    expect(best.variantId).toBe(runner.variants[0].id);
    expect(best.price).toBe(1700);
    expect(best.inStock).toBe(false);
    expect((await suggestions("run-base"))[0].variantId).toBe(null);
  });

  test("stale hits never expose hidden, deleted or orphaned catalog entries", async () => {
    await Category.updateOne({ _id: category.id }, { isVisible: false });
    expect(await suggestions("footw")).toEqual([]);
    expect(await suggestions("cloud")).toEqual([]);
    await Category.updateOne({ _id: category.id }, { isVisible: true });
    await Subcategory.updateOne({ _id: subcategory.id }, { isVisible: false });
    expect(await suggestions("running sh")).toEqual([]);
    expect(await suggestions("cloud")).toEqual([]);
    await Subcategory.updateOne({ _id: subcategory.id }, { isVisible: true });
    await Product.updateOne({ _id: runner.id }, { visible: false });
    expect(await suggestions("cloud")).toEqual([]);
    await Product.updateOne({ _id: runner.id }, { visible: true });
    await Product.deleteOne({ _id: other.id });
    expect(await suggestions("laces")).toEqual([]);
    await Product.updateOne({ _id: runner.id }, { $set: { variants: [] } });
    expect((await suggestions("run-red-42")).some(item => item.productId === runner.id)).toBe(false);
  });

  test("a failed index write leaves the checkpoint intact and can replay committed writes", async () => {
    await syncBatch(elastic, db(), index);
    const checkpoint = db().collection("catalog_search_checkpoints");
    const previous = await checkpoint.findOne({ _id: index });
    await Product.updateOne({ _id: runner.id }, { name: "Trail Glider" });
    await expect(syncBatch(elastic, db(), index, {
      apply: async () => { throw new Error("fixture index outage"); },
    })).rejects.toThrow(/fixture index outage/);
    expect(await checkpoint.findOne({ _id: index })).toEqual(previous);
    await syncBatch(elastic, db(), index);
    expect((await suggestions("trail gli")).some(item => item.productId === runner.id)).toBeTruthy();
    expect(await suggestions("cloud")).toEqual([]);
  }, 30000);

  test("repeatable backfill switches the alias to a fresh version", async () => {
    const old = index;
    await Product.updateOne({ _id: runner.id }, { name: "Trail Runner" });
    index = await rebuildCatalog(elastic, db());
    try {
      expect(index).not.toBe(old);
      expect(await activeIndices(elastic)).toEqual([index]);
      expect((await suggestions("trail"))[0]).toBeTruthy();
    } finally {
      if (index !== old) await elastic.indices.delete({ index: old });
    }
  });

  test("falls back on a real connection refusal and recovers the primary search", async () => {
    const original = { ...config.elasticsearch };
    const primary = await suggestions("cloud");
    expect(primary[0]).toMatchObject({ kind: "product", productId: runner.id });

    try {
      await closeClient();
      Object.assign(config.elasticsearch, {
        url: "http://127.0.0.1:1", username: undefined, password: undefined, caPath: undefined,
      });
      expect(await suggestions("cloud")).toEqual(primary);

      await closeClient();
      Object.assign(config.elasticsearch, original);
      elastic = getClient();
      const now = Date.now;
      jest.spyOn(Date, "now").mockImplementation(() => now() + 6000);
      const probe = jest.spyOn(elastic, "search");
      expect(await suggestions("cloud")).toEqual(primary);
      expect(probe).toHaveBeenCalledTimes(1);
    } finally {
      await closeClient();
      Object.assign(config.elasticsearch, original);
      elastic = getClient();
    }
  });

});
