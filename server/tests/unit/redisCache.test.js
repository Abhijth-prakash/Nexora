const { cachedProductDetail } = require("../../src/redis");
const { isEnabled } = require("../../src/redis/client");
const { listKey, detailKey } = require("../../src/redis/keys");

test("catalog key includes all query fields in a stable order", () => {
  const query = { page: 2, limit: 12, brand: "A,B", category: "shoes", sort: "low", search: "red&blue" };
  expect(listKey("epoch", "version", query)).toBe("products:list:v2:epoch:version:brand=A%2CB&category=shoes&limit=12&page=2&search=red%26blue&sort=low");
  expect(listKey("epoch", "version", { ...query, ignored: undefined })).toBe(listKey("epoch", "version", query));
  expect(listKey("epoch", "version", { ...query, subCategory: "other" })).not.toBe(listKey("epoch", "version", query));
  expect(detailKey("ABCD")).toBe(detailKey("abcd"));
});

test("product loading works with Redis disabled", async () => {
  expect(isEnabled()).toBe(false);
  const fixture = { price: 42 };
  expect(await cachedProductDetail("product", async () => fixture)).toBe(fixture);
});

