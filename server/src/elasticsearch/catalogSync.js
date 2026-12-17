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

async function syncBatch(client, db, index, { apply = syncEntity, signal, onStream } = {}) {
  const checkpoints = db.collection("catalog_search_checkpoints");
  const checkpoint = await checkpoints.findOne({ _id: index });
  if (!checkpoint || signal?.aborted) return;
  const stream = watchCatalog(db, checkpoint.resumeToken
    ? { resumeAfter: checkpoint.resumeToken }
    : { startAtOperationTime: checkpoint.operationTime });

  let closing;
  const close = () => closing ??= Promise.resolve().then(() => stream.close());
  onStream?.(close);
  try {
    // Recheck the alias regularly so a newly built index can take over.
    for (let i = 0; i < 100 && !signal?.aborted; i++) {
      let event;
      try {
        event = await stream.tryNext();
      } catch (error) {
        if (signal?.aborted && closing) return;
        throw error;
      }
      if (signal?.aborted) return;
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
    try {
      await close();
    } finally {
      onStream?.(undefined);
    }
  }
}

let worker;
let stopping = false;
function startCatalogSync() {
  if (worker || stopping || !config.elasticsearch.url || !config.elasticsearch.sync) return;
  const controller = new AbortController();
  worker = { controller };
  worker.task = run(worker);
  void worker.task.catch(() => {
    if (!stopping) logger.error("Catalog synchronization stopped unexpectedly");
  });
}

async function stopCatalogSync(report = () => {}) {
  stopping = true;
  if (!worker) {
    report("info", "Elasticsearch catalog synchronization shutdown skipped. Worker was never started.");
    return;
  }
  worker.controller.abort();
  report("info", "Elasticsearch catalog synchronization stopped accepting new work.");
  const [stream, indexing] = await Promise.allSettled([worker.closeStream?.(), worker.task]);
  if (indexing.status === "fulfilled") {
    report("info", "All active Elasticsearch indexing operations completed.");
  }
  if (stream.status === "rejected" || indexing.status === "rejected") {
    throw new Error("Catalog synchronization cleanup failed", {
      cause: stream.status === "rejected" ? stream.reason : indexing.reason,
    });
  }
  report("info", "Elasticsearch catalog synchronization stopped.");
}

async function run(current) {
  const { signal } = current.controller;
  let lastFailure;
  while (!signal.aborted) {
    let wait = 5000;
    try {
      const client = getClient();
      const [index] = await activeIndices(client);
      if (index && !signal.aborted) {
        await syncBatch(client, mongoose.connection.db, index, {
          signal,
          onStream: close => { current.closeStream = close; },
        });
        wait = 250;
      }
      lastFailure = undefined;
    } catch (error) {
      if (signal.aborted) throw error;
      const historyLost = error.code === 286 || error.code === 280;
      const message = historyLost ? "Catalog sync history expired; rebuild the index" : "Catalog sync failed; retry scheduled";
      if (lastFailure !== message) logger.warn(message, { provider: "Elasticsearch" });
      lastFailure = message;
      if (historyLost) wait = 30_000;
    }
    try {
      if (!signal.aborted) await delay(wait, undefined, { ref: false, signal });
    } catch (error) {
      if (!signal.aborted || error.name !== "AbortError") throw error;
    }
  }
}

module.exports = { startCatalogSync, stopCatalogSync, syncBatch, affectsSearch };
