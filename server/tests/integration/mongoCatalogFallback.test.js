const express = require("express");
const request = require("supertest");
const mongoose = require("mongoose");
const { errors } = require("@elastic/elasticsearch");
const config = require("../../config/config");
const router = require("../../routes/user/ProductRoutes");
const { errorHandler } = require("../../middilewares/errorHandler");
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const { getClient, closeClient } = require("../../src/elasticsearch/client");
const MongoCatalogSearchService = require("../../services/MongoCatalogSearchService");
const { mongoFixture } = require("../setup/mongo");

const app = express();
app.use("/api/users", router);
app.use(errorHandler);
const suggest = query => request(app).get("/api/users/catalog/suggestions").query(query);

describe("catalog suggestions with MongoDB fallback", () => {
  mongoFixture();
  let catalog;
  let parent;
  let child;
  let exact;
  let related;
  let tick = 0;
  const connectionFailure = () => new errors.ConnectionError("private test provider failure");

  beforeAll(async () => {
    config.elasticsearch.url = "http://127.0.0.1:1";
    catalog = getClient();
    parent = await Category.create({ name: "Shoes", description: "Performance footwear" });
    child = await Subcategory.create({ name: "Running Shoes", category: parent._id });
    const hiddenParent = await Category.create({ name: "Shoes Archive", isVisible: false });
    const hiddenChild = await Subcategory.create({ name: "Shoes Hidden", category: parent._id, isVisible: false });
    const orphanParentChild = await Subcategory.create({ name: "Shoes Orphan", category: hiddenParent._id });
    const put = (name, fields = {}) => Product.create({
      name, description: "Daily wear", brand: "Nexora", category: parent._id, subCategory: child._id,
      price: 100, stock: 2, ...fields,
    });
    exact = await put("Runner", { variants: [{ sku: "RUN+BLUE", color: "Blue", price: 90, stock: 0 }] });
    related = await put("Trail (A+B)", { price: 200 });
    await Promise.all([
      put("Runner Pro"), put("The Runner Guide"), put("Trail AAAB"),
      put("Runner Hidden", { visible: false }),
      put("Runner Hidden Child", { subCategory: hiddenChild._id }),
      put("Runner Hidden Parent", { category: hiddenParent._id, subCategory: orphanParentChild._id }),
      put("Runner Mismatched Parent", { subCategory: orphanParentChild._id }),
    ]);
  });

  beforeEach(() => {
    tick += 6000;
    const offset = tick;
    const now = Date.now;
    jest.spyOn(Date, "now").mockImplementation(() => now() + offset);
  });

  afterAll(async () => {
    config.elasticsearch.url = undefined;
    await closeClient();
  });

  test("listing combines indexed results with literal matches before filtering and paging", async () => {
    const list = query => request(app).get("/api/users/products").query(query).expect(200);
    const search = jest.spyOn(catalog, "search")
      .mockResolvedValueOnce({ hits: { hits: [{ _source: { kind: "product", entityId: exact.id } }] } })
      .mockRejectedValue(connectionFailure());
    expect((await list({ q: "blue" })).body.data.map(p => p._id)).toEqual([exact.id]);
    const first = await list({ q: "runner", brand: "Nexora", limit: 2, sort: "low" });
    expect(search).toHaveBeenCalledTimes(2);
    const next = await list({ q: "runner", brand: "Nexora", limit: 2, sort: "low", page: 2 });
    expect(first.body.data[0].catalogPrice).toBe(90);
    expect([...first.body.data, ...next.body.data].map(p => p.name).sort())
      .toEqual(["Runner", "Runner Pro", "The Runner Guide"]);
    expect((await list({ q: "Trail (A+B)" })).body.data.map(p => p._id)).toEqual([related.id]);
    expect((await list({ q: "runner", minprice: 150 })).body.data).toEqual([]);
    expect((await list({ q: "absent keyword" })).body.data).toEqual([]);
  });

  test("rejects malformed input before provider selection", async () => {
    const search = jest.spyOn(catalog, "search");
    for (const query of [{ q: "a" }, { q: "running", limit: 11 }, { q: "running", page: 7 }, { q: "running", other: "x" }]) {
      await suggest(query).expect(400);
    }
    expect(search).not.toHaveBeenCalled();
  });

  test("keeps ranked hits and checks MongoDB for description-only matches", async () => {
    jest.spyOn(catalog, "search")
      .mockResolvedValueOnce({ hits: { hits: [{ _source: { kind: "product", entityId: exact.id } }] } })
      .mockResolvedValueOnce({ hits: { hits: [] } });
    const fallback = jest.spyOn(MongoCatalogSearchService, "findCandidates");
    const response = await suggest({ q: "runner" }).expect(200);
    expect(response.body.data).toEqual([expect.objectContaining({ kind: "product", productId: exact.id, variantId: null, price: 100 })]);
    expect(fallback).not.toHaveBeenCalled();
    const result = await suggest({ q: "daily wear", category: parent.id, limit: 2, page: 2 }).expect(200);
    expect(result.body.data).toHaveLength(2);
    expect(result.body.data.every(item => item.kind === "product" && !item.name.includes("Hidden"))).toBe(true);
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  test("falls back on a connection failure, ranks names, and excludes hidden or mismatched products", async () => {
    const search = jest.spyOn(catalog, "search").mockRejectedValue(connectionFailure());
    const response = await suggest({ q: "  rUnNeR  ", limit: 2 }).expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body.data.map(item => item.name)).toEqual(["Runner", "Runner Pro"]);
    const next = await suggest({ q: "runner", limit: 2, page: 2 }).expect(200);
    expect(next.body.data.map(item => item.name)).toEqual(["The Runner Guide"]);
    expect(search).toHaveBeenCalledTimes(1);
  });

  test("falls back on timeout, matches taxonomy and related products, and preserves exact variant SKU display", async () => {
    jest.spyOn(catalog, "search").mockResolvedValue({ timed_out: true });
    const { body } = await suggest({ q: "sHOes", limit: 10 }).expect(200);
    expect(body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "category", categoryId: parent.id, name: "Shoes" }),
      expect.objectContaining({ kind: "subcategory", subCategoryId: child.id }),
      expect.objectContaining({ kind: "product", productId: related.id }),
    ]));
    const result = await suggest({ q: "RUN+BLUE" }).expect(200);
    expect(result.body.data).toEqual([{
      kind: "product", productId: exact.id, variantId: exact.variants[0].id, name: "Runner",
      detail: "Nexora · blue", thumbnail: null, price: 90, inStock: false,
    }]);
  });

  test("escapes literal input, uses category descriptions, and supports filtered price sorting", async () => {
    jest.spyOn(catalog, "search").mockRejectedValue(connectionFailure());
    const literal = await suggest({ q: "(A+B)" }).expect(200);
    expect(literal.body.data.map(item => item.name)).toEqual(["Trail (A+B)"]);
    expect((await suggest({ q: ".*" }).expect(200)).body.data).toEqual([]);
    const filtered = await suggest({
      q: "footwear", category: parent.id, subCategory: child.id, sort: "high", limit: 10,
    }).expect(200);
    const products = filtered.body.data.filter(item => item.kind === "product");
    expect(products[0].productId).toBe(related.id);
    expect(products).toHaveLength(5);
    expect(new Set(products.map(item => item.productId)).size).toBe(products.length);
  });

  test("returns a sanitized 503 when both providers fail", async () => {
    jest.spyOn(catalog, "search").mockRejectedValue(connectionFailure());
    jest.spyOn(MongoCatalogSearchService, "findCandidates").mockRejectedValue(
      new mongoose.mongo.MongoNetworkError("private MongoDB connection information")
    );
    const { body } = await suggest({ q: "runner" }).expect(503);
    expect(body.error).toEqual({
      code: "SERVICE_UNAVAILABLE", statusCode: 503, message: "Service temporarily unavailable",
    });
    expect(JSON.stringify(body)).not.toContain("private");
  });

  test("does not fall back on an unexpected provider error", async () => {
    jest.spyOn(catalog, "search").mockRejectedValue(new TypeError("private programming error"));
    const fallback = jest.spyOn(MongoCatalogSearchService, "findCandidates");
    const { body } = await suggest({ q: "runner" }).expect(500);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(fallback).not.toHaveBeenCalled();
  });

  test("resumes Elasticsearch after an outage and a successful probe", async () => {
    const search = jest.spyOn(catalog, "search").mockRejectedValueOnce(connectionFailure());
    await suggest({ q: "runner" }).expect(200);
    const later = Date.now() + 6000;
    Date.now.mockReturnValue(later);
    search.mockResolvedValueOnce({ hits: { hits: [] } });
    const recovered = await suggest({ q: "runner" }).expect(200);
    expect(recovered.body.data[0].productId).toBe(exact.id);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
