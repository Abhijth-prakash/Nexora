const { Types } = require("mongoose");
const { atlasSearch } = require("../../config/config");
const { MAX_CANDIDATES } = require("../../utils/catalogSearchLimits");

const words = value => value.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
const equals = (path, value) => ({ equals: { path, value } });
const embedded = operator => ({ embeddedDocument: { path: "variants", operator } });
const any = should => ({ compound: { should, minimumShouldMatch: 1 } });

function filtersFor(kind, { category, subCategory }) {
  const filters = [equals(kind === "product" ? "visible" : "isVisible", true)];
  if (category) filters.push(equals(kind === "category" ? "_id" : "category", new Types.ObjectId(category)));
  if (subCategory) filters.push(equals(kind === "product" ? "subCategory" : "_id", new Types.ObjectId(subCategory)));
  return filters;
}

// Match complete tokens across fields and allow a prefix only on the last token.
function tokenClause(kind, query, prefix) {
  const match = paths => prefix
    ? paths.map(path => ({ autocomplete: { path, query } }))
    : [{ text: { path: paths, query } }];
  if (kind !== "product") return match(["name"])[0];
  return any([
    ...match(["name", "brand", "color", "size"]),
    embedded(any(match(["variants.color", "variants.size"]))),
  ]);
}

function pipelineFor(kind, q, filters = {}) {
  const terms = words(q);
  const should = [];
  if (kind === "product") {
    const sku = q.toLowerCase();
    const exact = any([equals("sku", sku), embedded(equals("variants.sku", sku))]);
    exact.compound.score = { constant: { value: 1000 } };
    should.push(exact);
  }
  if (terms.length) {
    should.push({ phrase: { path: "name", query: q, score: { boost: { value: 6 } } } });
    should.push({ compound: {
      must: terms.map((term, i) => tokenClause(kind, term, i === terms.length - 1)),
    } });
  }
  if (!should.length) return [];
  const projection = { _id: 1, score: { $meta: "searchScore" } };
  if (kind === "product") Object.assign(projection, {
    sku: 1, name: 1, brand: 1, color: 1, size: 1,
    "variants._id": 1, "variants.sku": 1, "variants.color": 1, "variants.size": 1,
  });
  return [
    { $search: {
      index: atlasSearch.indexes[kind],
      compound: { filter: filtersFor(kind, filters), should, minimumShouldMatch: 1 },
    } },
    // Product suggestions count only offers that pass same-variant validation.
    ...(kind === "product" ? [] : [{ $limit: MAX_CANDIDATES }]),
    { $project: projection },
  ];
}

module.exports = { pipelineFor, words };
