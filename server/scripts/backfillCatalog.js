const mongoose = require("mongoose");
const config = require("../config/config");
const logger = require("../utils/logger");
const { getClient, closeClient } = require("../src/elasticsearch/client");
const { CatalogIndexError } = require("../src/elasticsearch/errors");
const { rebuildCatalog } = require("../src/elasticsearch/catalogIndex");

let stage = "configuration";

async function main() {
  try {
    const client = getClient();
    if (!client || !config.MongoUrl) throw new CatalogIndexError("Configure MongoUrl and ELASTICSEARCH_URL");
    stage = "MongoDB connection";
    await mongoose.connect(config.MongoUrl, { serverSelectionTimeoutMS: 5000 });
    stage = "index backfill";
    const index = await rebuildCatalog(client, mongoose.connection.db);
    logger.info("Catalog search backfill finished", { index });
  } finally {
    await Promise.all([closeClient(), mongoose.disconnect()]);
  }
}

main().catch(error => {
  logger.error("Catalog search backfill failed", {
    stage,
    type: error.name,
    code: typeof error.code === "string" && /^[A-Z0-9_]{1,80}$/.test(error.code) ? error.code : undefined,
    status: error.meta?.statusCode,
    ...(error instanceof CatalogIndexError && { reason: error.message, ...error.diagnostics }),
  });
  process.exitCode = 1;
});
