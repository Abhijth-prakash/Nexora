const { documentsFor } = require("../../src/elasticsearch/catalogIndex");
const { suggestionQuery } = require("../../src/elasticsearch/search");
const { captureCatalogResumeToken } = require("../../src/elasticsearch/catalogChanges");
const { affectsSearch } = require("../../src/elasticsearch/catalogSync");

test("catalog documents expose only search fields and use stable base and variant IDs", () => {
  const product = {
    _id: "p", name: "Runner", visible: true, brand: "Nexora", color: "white", sku: "RUN-B",
    stock: 44, price: 10, description: "private-to-index", category: "c", subCategory: "s",
    images: ["https://images.example/runner.jpg"],
    variants: [{ _id: "v", sku: "RUN-RED", color: "red", price: 20, public_ids: ["private"] }],
  };
  const documents = documentsFor("product", product);
  expect(documents.map(doc => doc.id)).toEqual(["product:p:base", "product:p:v"]);
  expect(documents[1].source.sku).toBe("run-red");
  expect(documents[1].source.autocomplete).toMatch(/Runner.*red/);
  expect(JSON.stringify(documents)).not.toMatch(/private|stock|price/);
  expect(documentsFor("product", { ...product, visible: false })).toEqual([]);
  expect(documentsFor("product", { ...product, variants: [] }).length).toBe(1);
  expect(documentsFor("subcategory", { _id: "s", category: "c", name: "Running", isVisible: true })[0].source.categoryId).toBe("c");
});

test("search config combines exact SKU and prefix ranking with product collapse", () => {
  const query = suggestionQuery("RUN-001");
  expect(query.query.bool.should[0].constant_score.filter.term.sku).toBe("run-001");
  expect(query.query.bool.should[2].multi_match.type).toBe("bool_prefix");
  expect(query.collapse.field).toBe("groupId");
});

test("catalog sync ignores live stock changes but indexes variant edits and removals", () => {
  const update = (updatedFields, removedFields = [], truncatedArrays = []) =>
    ({ operationType: "update", updateDescription: { updatedFields, removedFields, truncatedArrays } });
  expect(affectsSearch(update({ "variants.0.stock": 1, updatedAt: new Date() }), "product")).toBe(false);
  expect(affectsSearch(update({ "variants.0.sku": "RED" }), "product")).toBe(true);
  expect(affectsSearch(update({}, [], [{ field: "variants", newSize: 0 }]), "product")).toBe(true);
  expect(affectsSearch(update({}, ["variants.0"]), "product")).toBe(true);
  expect(affectsSearch(update({ isVisible: false }), "category")).toBe(true);
});

test("captures the initial change-stream token even without a catalog event", async () => {
  const token = { _data: "fixture-token" };
  let closed = false;
  const db = {
    watch(pipeline) {
      expect(pipeline[0].$match["ns.coll"].$in.includes("products")).toBeTruthy();
      return {
        async tryNext() { this.resumeToken = token; return null; },
        async close() { closed = true; },
      };
    },
  };
  expect(await captureCatalogResumeToken(db)).toEqual(token);
  expect(closed).toBe(true);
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
  await expect(captureCatalogResumeToken(db)).rejects.toMatchObject({
    name: "CatalogIndexError",
    message: "MongoDB user lacks permission to watch database changes",
  });
});

