const { errors } = require("@elastic/elasticsearch");
const { MAX_CANDIDATES } = require("../../utils/catalogSearchLimits");
const { ServiceUnavailableError } = require("../../utils/errors");
const { getClient } = require("./client");
const { ALIAS } = require("./catalogIndex");

function suggestionQuery(q, { category, subCategory } = {}) {
  const filter = [];
  if (category) {
    const id = category.toLowerCase();
    filter.push({ bool: { should: [
      { term: { categoryId: id } },
      { bool: { filter: [{ term: { kind: "category" } }, { term: { entityId: id } }] } },
    ], minimum_should_match: 1 } });
  }
  if (subCategory) filter.push({ term: { subCategoryId: subCategory.toLowerCase() } });
  return {
    index: ALIAS,
    size: MAX_CANDIDATES,
    track_total_hits: false,
    timeout: "300ms",
    allow_partial_search_results: false,
    collapse: { field: "groupId" },
    _source: ["kind", "entityId", "variantId"],
    query: { bool: {
      minimum_should_match: 1,
      filter,
      should: [
        { constant_score: { filter: { term: { sku: q.toLowerCase() } }, boost: 1000 } },
        { match_phrase: { name: { query: q, boost: 6 } } },
        { multi_match: {
          query: q, type: "bool_prefix", operator: "and",
          fields: ["autocomplete", "autocomplete._2gram", "autocomplete._3gram"],
        } },
      ],
    } },
  };
}

function unavailable(reason, cause) {
  const error = ServiceUnavailableError.fromProvider("Elasticsearch", cause);
  error.reason = reason;
  return error;
}

async function findCandidates(q, filters) {
  const client = getClient();
  if (!client) throw unavailable("not_configured");

  const signal = AbortSignal.timeout(500);
  let result;
  try {
    result = await client.search(suggestionQuery(q, filters), { requestTimeout: 450, signal });
  } catch (error) {
    if (error instanceof errors.TimeoutError ||
        (error instanceof errors.RequestAbortedError && signal.aborted)) {
      throw unavailable("timeout", error);
    }
    if (error instanceof errors.ConnectionError || error instanceof errors.NoLivingConnectionsError) {
      throw unavailable("connection", error);
    }
    if (error instanceof errors.ResponseError) {
      const status = error.meta?.statusCode;
      const missingIndex = status === 404 && error.meta?.body?.error?.type === "index_not_found_exception";
      if (missingIndex || [408, 429, 502, 503, 504].includes(status)) {
        throw unavailable(missingIndex ? "index_unavailable" : "upstream_unavailable", error);
      }
    }
    throw error;
  }
  if (result.timed_out) throw unavailable("timeout");
  return result.hits.hits.map(hit => hit._source);
}

module.exports = { findCandidates, suggestionQuery };
