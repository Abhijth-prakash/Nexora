const logger = require("../../utils/logger");
const { createSearchCircuit } = require("../../src/elasticsearch/searchCircuit");
const { ServiceUnavailableError } = require("../../utils/errors");
const escapeRegex = require("../../utils/escapeRegex");
const { catalogSuggestionsQuery } = require("../../utils/requestValidation");

test("escapes literal regex operators", () => {
  const query = "Trail (A+B).*[7]";
  const pattern = new RegExp(escapeRegex(query), "i");
  expect(pattern.test(query.toLowerCase())).toBe(true);
  expect(pattern.test("Trail AAAB 7")).toBe(false);
});

test("trims suggestions and enforces safe query and page bounds", () => {
  expect(catalogSuggestionsQuery.validate({ q: "  Trail  " }).value).toEqual({ q: "Trail", page: 1, limit: 8 });
  for (const input of [{ q: "a" }, { q: "x".repeat(81) }, { q: "a\0b" }, { q: "shoe", limit: 11 }, { q: "shoe", page: 7 }]) {
    expect(catalogSuggestionsQuery.validate(input).error).toBeDefined();
  }
});

test("opens on an eligible failure, allows one recovery probe and returns empty primary results", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(1000);
  const warn = jest.spyOn(logger, "warn").mockImplementation(() => {});
  const recover = jest.spyOn(logger, "info").mockImplementation(() => {});
  const find = jest.fn().mockRejectedValueOnce(ServiceUnavailableError.fromProvider("Elasticsearch"));
  const search = createSearchCircuit(find);

  await expect(search("shoe")).resolves.toBeNull();
  await expect(search("boot")).resolves.toBeNull();
  expect(find).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);

  let finish;
  find.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  clock.mockReturnValue(6000);
  const probe = search("cap");
  await expect(search("socks")).resolves.toBeNull();
  finish([]);
  await expect(probe).resolves.toEqual([]);
  expect(recover).toHaveBeenCalledTimes(1);

  find.mockResolvedValueOnce([{ entityId: "primary" }]);
  await expect(search("belt")).resolves.toEqual([{ entityId: "primary" }]);
});

test("does not swallow programming errors", async () => {
  const failure = new TypeError("unexpected provider response");
  const search = createSearchCircuit(jest.fn().mockRejectedValue(failure));
  await expect(search("shoe")).rejects.toBe(failure);
});
