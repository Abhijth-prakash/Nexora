const logger = require("../../utils/logger");
const { ServiceUnavailableError } = require("../../utils/errors");

const COOLDOWN_MS = 5000;

function createSearchCircuit(findCandidates) {
  let retryAt;
  let probing = false;

  // null indicates an eligible outage. An empty hit array is a successful search.
  return async function primary(q, filters) {
    const recovering = retryAt !== undefined;
    if (recovering && (probing || Date.now() < retryAt)) return null;
    if (recovering) probing = true;

    try {
      const hits = await findCandidates(q, filters);
      if (recovering) {
        retryAt = undefined;
        logger.info("Elasticsearch catalog search recovered");
      }
      return hits;
    } catch (error) {
      if (!(error instanceof ServiceUnavailableError) || error.provider !== "Elasticsearch") throw error;
      if (retryAt === undefined) {
        logger.warn("MongoDB catalog fallback activated", { provider: "Elasticsearch", reason: error.reason });
      }
      retryAt = Date.now() + COOLDOWN_MS;
      return null;
    } finally {
      if (recovering) probing = false;
    }
  };
}

module.exports = { createSearchCircuit };
