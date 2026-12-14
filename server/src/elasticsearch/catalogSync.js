const { setTimeout: delay } = require("node:timers/promises");
const mongoose = require("mongoose");
const config = require("../../config/config");
const logger = require("../../utils/logger");
const { getClient } = require("./client");
const { activeIndices, syncEntity } = require("./catalogIndex");
const { kinds, watchCatalog } = require("./catalogChanges");

function affectsSearch(event, kind) {
  if (event.operationType !== "update" || !event.updateDescription) return true;
  const { updatedFields, removedFields, truncatedArrays } = event.updateDescription;
  const paths = [...Object.keys(updatedFields), ...removedFields, ...(truncatedArrays ?? []).map(array => array.field)];
  // Stock, prices and reviews are read from MongoDB when suggestions are hydrated.
  const indexed = kind === "product"
    ? /^(name|brand|color|size|sku|images|category|subCategory|visible)(\.|$)|^variants(?:\.\d+(?:\.(?:_id|color|sku|size|images)(?:\..*)?)?)?$/
    : /^(name|category|image|isVisible)(\.|$)/;
  return paths.some(path => indexed.test(path));
}

async function syncBatch(client, db, index, { apply = syncEntity } = {}) {
  const checkpoints = db.collection("catalog_search_checkpoints");
  const checkpoint = await checkpoints.findOne({ _id: index });
  if (!checkpoint) return;
  const stream = watchCatalog(db, checkpoint.resumeToken
    ? { resumeAfter: checkpoint.resumeToken }
    : { startAtOperationTime: checkpoint.operationTime });

  try {
    // Recheck the alias regularly so a newly built index can take over.
    for (let i = 0; i < 100; i++) {
      const event = await stream.tryNext();
      if (!event) {
        // Persist the high-water mark during idle periods as well.
        if (stream.resumeToken) {
          await checkpoints.updateOne({ _id: index }, { $set: { resumeToken: stream.resumeToken } });
        }
        return;
      }
      const kind = kinds[event.ns.coll];
      if (affectsSearch(event, kind)) await apply(client, index, kind, event.documentKey._id);
      await checkpoints.updateOne({ _id: index }, { $set: { resumeToken: event._id } });
    }
  } finally {
    await stream.close();
  }
}

let started = false;
function startCatalogSync() {
  if (started || !config.elasticsearch.url || !config.elasticsearch.sync) return;
  started = true;
  void run();
}

async function run() {
  let lastFailure;
  for (;;) {
    try {
      const client = getClient();
      const [index] = await activeIndices(client);
      if (index) await syncBatch(client, mongoose.connection.db, index);
      lastFailure = undefined;
      await delay(index ? 250 : 5000, undefined, { ref: false });
    } catch (error) {
      const historyLost = error.code === 286 || error.code === 280;
      const message = historyLost ? "Catalog sync history expired; rebuild the index" : "Catalog sync failed; retry scheduled";
      if (lastFailure !== message) logger.warn(message, { provider: "Elasticsearch" });
      lastFailure = message;
      await delay(historyLost ? 30_000 : 5000, undefined, { ref: false });
    }
  }
}

module.exports = { startCatalogSync, syncBatch, affectsSearch };
