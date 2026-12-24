const mongoose = require("mongoose");
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const { atlasSearch } = require("../../config/config");
const { MAX_CANDIDATES } = require("../../utils/catalogSearchLimits");
const { ServiceUnavailableError } = require("../../utils/errors");
const { pipelineFor, words } = require("./query");

const models = { product: Product, category: Category, subcategory: Subcategory };
const fold = word => word.normalize("NFD").replace(/\p{M}/gu, "");

// Atlas returns a parent document. Recheck the tokens against one offer at a
// time so different variants cannot jointly satisfy a color/size combination.
function productHit(product, sku, terms) {
  const variants = product.variants ?? [];
  if (product.sku?.toLowerCase() === sku) return { exact: true, variantId: null };
  const exact = variants.find(variant => variant.sku?.toLowerCase() === sku);
  if (exact) return { exact: true, variantId: String(exact._id) };
  if (!terms.length) return null;

  const shared = words([product.name, product.brand].join(" "));
  const required = terms.map((term, i) => i === terms.length - 1
    ? word => fold(word).startsWith(fold(term))
    : word => word === term
  ).filter(match => !shared.some(match));
  const matches = offer => {
    const tokens = words([offer.color ?? product.color, ...(offer.size ?? product.size ?? [])].join(" "));
    return required.every(match => tokens.some(match));
  };
  if (matches(product)) return { variantId: null };
  const variant = variants.find(matches);
  return variant ? { variantId: String(variant._id) } : null;
}

async function searchCollection(kind, q, filters) {
  const pipeline = pipelineFor(kind, q, filters);
  if (!pipeline.length) return [];
  const { timeoutMS } = atlasSearch;
  const query = models[kind].aggregate(pipeline).option({ timeoutMS, maxTimeMS: timeoutMS });
  const terms = words(q);
  const sku = q.toLowerCase();
  const hits = [];
  // Each embedded token can match a different variant. Keep one ranked cursor
  // and one deadline across batches until we have enough valid offers.
  const limited = kind === "product" && !filters.listing;
  const cursor = limited
    ? query.option({ batchSize: MAX_CANDIDATES, signal: AbortSignal.timeout(timeoutMS) })
      .cursor({ batchSize: MAX_CANDIDATES })
    : null;
  try {
    const rows = cursor ?? await query.exec();
    for await (const row of rows) {
      const offer = kind === "product" ? productHit(row, sku, terms) : {};
      if (offer) hits.push({ kind, entityId: String(row._id), score: row.score, ...offer });
      if (limited && hits.length === MAX_CANDIDATES) break;
    }
  } finally {
    if (cursor) await cursor.close();
  }
  return hits;
}

function outageReason(error) {
  const { mongo } = mongoose;
  if (error.name === "TimeoutError" || error instanceof mongo.MongoOperationTimeoutError || [50, 262].includes(error.code)) return "timeout";
  if (error instanceof mongo.MongoNetworkError || error instanceof mongo.MongoServerSelectionError ||
      error instanceof mongoose.Error.MongooseServerSelectionError) return "connection";
  if (error instanceof mongo.MongoServerError && (
    [6, 7, 89, 91, 189, 11600, 11602].includes(error.code) ||
    /mongot.*(unavailable|connect|timeout)|search index .*not found|\$search stage is only allowed on MongoDB Atlas/i.test(error.message)
  )) return "upstream_unavailable";
}

async function findCandidates(q, filters = {}) {
  const kinds = filters.listing ? ["product"] : filters.subCategory
    ? ["product", "subcategory"] : ["product", "category", "subcategory"];
  try {
    const groups = await Promise.all(kinds.map(kind => searchCollection(kind, q, filters)));
    const hits = groups.flat();
    if (!filters.listing) {
      hits.sort((a, b) => Number(!!b.exact) - Number(!!a.exact) || b.score - a.score);
      hits.length = Math.min(hits.length, MAX_CANDIDATES);
    }
    return hits.map(({ kind, entityId, variantId }) =>
      kind === "product" ? { kind, entityId, variantId } : { kind, entityId });
  } catch (error) {
    const reason = outageReason(error);
    if (!reason) throw error;
    const unavailable = ServiceUnavailableError.fromProvider("Atlas Search", error);
    unavailable.reason = reason;
    throw unavailable;
  }
}

module.exports = { findCandidates };
