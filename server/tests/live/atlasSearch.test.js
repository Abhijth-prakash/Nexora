// Explicit opt-in only. The fixture must already contain the three named indexes,
// Footwear > Running Shoes and Cloud Runner (Nexora, red 42, SKU RUN-RED-42).
// Use a read-only test account. Never fall back to the application's MongoUrl.
const mongoose = require("mongoose");
const { findCandidates } = require("../../src/atlasSearch/search");

beforeAll(async () => {
  const uri = process.env.ATLAS_SEARCH_TEST_URI;
  if (!uri) throw new Error("Set ATLAS_SEARCH_TEST_URI for the isolated Atlas fixture");
  await mongoose.connect(uri, {
    dbName: "nexora_search_test", autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000,
  });
});
afterAll(() => mongoose.disconnect());

test("live Atlas resolves the same product and variant across fields and SKU", async () => {
  const [hit] = await findCandidates("run-red-42");
  expect(hit).toMatchObject({ kind: "product", variantId: expect.any(String) });
  expect(await findCandidates("cloud red 42")).toContainEqual(hit);
  expect(await findCandidates("cloud nex")).toContainEqual({ ...hit, variantId: null });
});

test.each([["foot", "category"], ["running sh", "subcategory"]])("live taxonomy %s", async (q, kind) => {
  expect(await findCandidates(q)).toContainEqual(expect.objectContaining({ kind }));
});
