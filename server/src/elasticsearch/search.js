const { ServiceUnavailableError } = require("../../utils/errors");
const { getClient } = require("./client");
const { ALIAS } = require("./catalogIndex");

function suggestionQuery(q) {
  return {
    index: ALIAS,
    size: 60,
    track_total_hits: false,
    timeout: "300ms",
    allow_partial_search_results: false,
    collapse: { field: "groupId" },
    _source: ["kind", "entityId", "variantId"],
    query: { bool: {
      minimum_should_match: 1,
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

async function findCandidates(q) {
  try {
    const client = getClient();
    if (!client) throw new Error("Elasticsearch is not configured");
    const result = await client.search(suggestionQuery(q), { requestTimeout: 450, signal: AbortSignal.timeout(500) });
    if (result.timed_out) throw new Error("Catalog search timed out");
    return result.hits.hits.map(hit => hit._source);
  } catch (error) {
    throw ServiceUnavailableError.fromProvider("Elasticsearch", error);
  }
}

module.exports = { findCandidates, suggestionQuery };
