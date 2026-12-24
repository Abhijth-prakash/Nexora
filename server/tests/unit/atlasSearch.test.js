const mongoose = require("mongoose");
const config = require("../../config/config");
config.searchProvider = "atlas";
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const atlas = require("../../src/atlasSearch/search");
const service = require("../../services/CatalogSearchService");
const fallback = require("../../services/MongoCatalogSearchService");
const logger = require("../../utils/logger");

const id = () => new mongoose.Types.ObjectId();
const parent = { _id: id(), name: "Footwear" };
const child = { _id: id(), category: parent._id, name: "Running Shoes" };
const red = { _id: id(), sku: "RUN-RED-42", color: "red", size: ["42"], price: 90, stock: 0 };
const blue = { _id: id(), color: "blue", size: ["43"] };
const shoe = {
  _id: id(), sku: "RUN-BASE", name: "Cloud Runner", brand: "Nexora",
  category: parent._id, subCategory: child._id, visible: true, color: "black", size: ["41"],
  variants: [blue, red], score: 3, price: 100, stock: 1, images: ["shoe.jpg"],
};

function aggregate(model, rows) {
  const operation = { option: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue(rows) };
  operation.cursor = jest.fn(() => ({
    async *[Symbol.asyncIterator]() { yield* await operation.exec(); },
    close: jest.fn(),
  }));
  jest.spyOn(model, "aggregate").mockReturnValue(operation);
  return operation;
}

function hydrate(model, rows) {
  jest.spyOn(model, "find").mockReturnValue({
    select: jest.fn().mockReturnThis(), setOptions: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(rows),
  });
}

beforeEach(() => {
  aggregate(Product, [shoe]);
  aggregate(Category, []);
  aggregate(Subcategory, []);
});

test.each([["clou", "name"], ["nex", "brand"], ["bla", "color"], ["4", "size"]])(
  "autocomplete %s includes the %s path and preserves a base hit", async (q, path) => {
    const hits = await atlas.findCandidates(q);
    expect(hits).toEqual([{ kind: "product", entityId: String(shoe._id), variantId: null }]);
    const pipeline = Product.aggregate.mock.calls[0][0];
    expect(pipeline[0].$search.index).toBe("nexora_products_search");
    expect(pipeline[0].$search.compound.filter).toContainEqual({ equals: { path: "visible", value: true } });
    expect(pipeline[0].$search.compound.should[2].compound.must[0].compound.should)
      .toContainEqual({ autocomplete: { path, query: q } });
    expect(JSON.stringify(pipeline)).not.toContain("fuzzy");
    expect(Product.aggregate.mock.results[0].value.option).toHaveBeenCalledWith({
      timeoutMS: config.atlasSearch.timeoutMS, maxTimeMS: config.atlasSearch.timeoutMS,
    });
  }
);

test.each([["run-base", null], ["RUN-red-42", String(red._id)]])("exact SKU %s outranks taxonomy", async (q, variantId) => {
  aggregate(Category, [{ ...parent, score: 2000 }]);
  const hits = await atlas.findCandidates(q);
  expect(hits[0]).toEqual({ kind: "product", entityId: String(shoe._id), variantId });
  const exact = Product.aggregate.mock.calls[0][0][0].$search.compound.should[0].compound;
  expect(exact.score.constant.value).toBe(1000);
  expect(exact.should[0].equals).toEqual({ path: "sku", value: q.toLowerCase() });
  expect(exact.should[1].embeddedDocument.operator.equals.path).toBe("variants.sku");
});

test("cross-field prefix and embedded attributes must resolve to one offer", async () => {
  expect((await atlas.findCandidates("cloud nexora re"))[0].variantId).toBe(String(red._id));
  expect((await atlas.findCandidates("cloud red 42"))[0].variantId).toBe(String(red._id));
  expect(await atlas.findCandidates("red 43")).toEqual([]);
  const clauses = Product.aggregate.mock.calls[1][0][0].$search.compound.should[2].compound.must;
  expect(clauses).toHaveLength(3);
  expect(clauses[1].compound.should[1].embeddedDocument.path).toBe("variants");
});

test("category and subcategory searches enforce visible state and ObjectId scope", async () => {
  aggregate(Product, []);
  aggregate(Category, [{ ...parent, score: 5 }]);
  aggregate(Subcategory, [{ ...child, score: 2 }]);
  expect(await atlas.findCandidates("foot", { category: String(parent._id) })).toEqual([
    { kind: "category", entityId: String(parent._id) },
    { kind: "subcategory", entityId: String(child._id) },
  ]);
  for (const [model, index, path] of [[Category, "nexora_categories_search", "_id"],
    [Subcategory, "nexora_subcategories_search", "category"]]) {
    const search = model.aggregate.mock.calls[0][0][0].$search;
    expect(search.index).toBe(index);
    expect(search.compound.filter).toEqual([
      { equals: { path: "isVisible", value: true } },
      { equals: { path, value: parent._id } },
    ]);
  }
  await atlas.findCandidates("run", { subCategory: String(child._id) });
  expect(Category.aggregate).toHaveBeenCalledTimes(1);
  expect(Subcategory.aggregate.mock.calls[1][0][0].$search.compound.filter)
    .toContainEqual({ equals: { path: "_id", value: child._id } });
});

test("listing keeps all matching product IDs beyond 60 before MongoDB filtering", async () => {
  aggregate(Product, Array.from({ length: 61 }, () => ({ ...shoe, _id: id() })));
  const stages = jest.spyOn(fallback, "productStages").mockResolvedValue([]);
  await service.productStages("cloud nex");
  expect(stages.mock.calls[0][1]).toHaveLength(61);
  expect(Product.aggregate.mock.calls[0][0].some(stage => stage.$limit)).toBe(false);
  expect(Category.aggregate).not.toHaveBeenCalled();
  expect(Subcategory.aggregate).not.toHaveBeenCalled();
});

test("public contract uses current variant values and rejects hidden parents", async () => {
  hydrate(Product, [shoe]);
  hydrate(Category, [parent]);
  hydrate(Subcategory, [child]);
  const args = { q: "RUN-RED-42", limit: 8 };
  expect(await service.suggest(args)).toEqual([{
    kind: "product", productId: String(shoe._id), variantId: String(red._id), name: shoe.name,
    detail: "Nexora · red", price: 90, inStock: false, thumbnail: "shoe.jpg",
  }]);
  hydrate(Category, []);
  jest.spyOn(fallback, "findCandidates").mockResolvedValue([]);
  expect(await service.suggest(args)).toEqual([]);
  expect(Category.find).toHaveBeenCalledWith(expect.objectContaining({ isVisible: true }));
  expect(Product.find).toHaveBeenCalledWith(expect.objectContaining({ visible: true }));
});

test("empty results still check the native description fallback", async () => {
  aggregate(Product, []);
  const secondary = jest.spyOn(fallback, "findCandidates").mockResolvedValue([]);
  expect(await service.suggest({ q: "absent", limit: 8 })).toEqual([]);
  expect(secondary).toHaveBeenCalledTimes(1);
});

test("unexpected query bugs are not treated as an outage", async () => {
  aggregate(Product, []).exec.mockRejectedValue(new TypeError("unexpected"));
  await expect(service.suggest({ q: "cloud", limit: 8 })).rejects.toThrow(TypeError);
});

test("timeout opens the circuit, falls back, logs safely and recovers", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(1000);
  const warn = jest.spyOn(logger, "warn").mockImplementation(() => {});
  const info = jest.spyOn(logger, "info").mockImplementation(() => {});
  aggregate(Product, [shoe]).exec.mockRejectedValueOnce(new mongoose.mongo.MongoOperationTimeoutError("private detail"));
  jest.spyOn(fallback, "findCandidates").mockResolvedValue([{ kind: "product", entityId: String(shoe._id) }]);
  hydrate(Product, [shoe]);
  hydrate(Category, [parent]);
  hydrate(Subcategory, [child]);
  const args = { q: "cloud", limit: 8 };
  expect((await service.suggest(args))[0].name).toBe(shoe.name);
  await service.suggest(args);
  expect(Product.aggregate).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith("MongoDB catalog fallback activated", { provider: "Atlas Search", reason: "timeout" });
  clock.mockReturnValue(6001);
  await service.suggest(args);
  expect(Product.aggregate).toHaveBeenCalledTimes(2);
  expect(info).toHaveBeenCalledWith("Atlas Search catalog search recovered", { provider: "Atlas Search" });
});

test("stops at 60 valid ranked products, including base-only products, and closes the cursor", async () => {
  const base = { ...shoe, variants: [], color: "red", size: ["42"] };
  const rows = Array.from({ length: 60 }, (_, i) => ({ ...base, _id: id(), score: 100 - i }));
  const invalid = { ...shoe, variants: [{ ...red, size: ["43"] }, { ...blue, size: ["42"] }] };
  const operation = aggregate(Product, []);
  const close = jest.fn();
  operation.cursor.mockReturnValue({
    async *[Symbol.asyncIterator]() {
      yield invalid;
      yield* rows;
      throw new Error("read beyond the validated limit");
    },
    close,
  });
  const hits = await atlas.findCandidates("red 42");
  expect(hits).toEqual(rows.map(row => ({ kind: "product", entityId: String(row._id), variantId: null })));
  expect(operation.cursor).toHaveBeenCalledWith({ batchSize: 60 });
  expect(close).toHaveBeenCalledTimes(1);
});

test("timeout during refill closes the cursor and never returns partial hits", async () => {
  const operation = aggregate(Product, []);
  const close = jest.fn();
  operation.cursor.mockReturnValue({
    async *[Symbol.asyncIterator]() {
      yield shoe;
      throw new DOMException("deadline", "TimeoutError");
    },
    close,
  });
  await expect(atlas.findCandidates("red 42")).rejects.toMatchObject({ reason: "timeout" });
  expect(close).toHaveBeenCalledTimes(1);
});
