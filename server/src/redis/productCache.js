const { randomUUID } = require("node:crypto");
const logger = require("../../utils/logger");
const cache = require("./cache");
const { isEnabled, run } = require("./client");
const keys = require("./keys");

let needsRecovery = false;
let recovery;
const pending = new Map();

function recoverProductCache() {
  if (!needsRecovery) return;
  if (!recovery) {
    needsRecovery = false;
    recovery = run("rotate product epoch", client => client.set(keys.productEpoch, randomUUID()))
      .then(result => {
        if (result !== "OK") needsRecovery = true;
      })
      .finally(() => { recovery = undefined; });
  }
  return recovery;
}

async function getVersion(scope, ttl) {
  if (recovery || needsRecovery) {
    await (recovery || recoverProductCache());
    if (needsRecovery) return null;
  }

  return run("read product cache version", async client => {
    const versionKeys = [keys.productEpoch, scope];
    let [epoch, version] = await client.mGet(versionKeys);
    if (!epoch || !version) {
      await Promise.all([
        !epoch && client.set(keys.productEpoch, randomUUID(), { NX: true }),
        !version && client.set(scope, randomUUID(), { NX: true, EX: ttl }),
      ]);
      [epoch, version] = await client.mGet(versionKeys);
    }
    return epoch && version ? { epoch, version } : null;
  });
}

function loadOnce(key, load) {
  if (!pending.has(key)) {
    const task = Promise.resolve().then(load).finally(() => pending.delete(key));
    pending.set(key, task);
  }
  return pending.get(key);
}

async function cachedProductList(query, load) {
  const version = await getVersion(keys.listVersion, keys.LIST_TTL);
  if (!version) return load();
  const key = keys.listKey(version.epoch, version.version, query);
  const existing = await cache.get(key);
  if (existing != null) return existing;

  return loadOnce(key, async () => {
    const data = await load();
    await cache.set(key, data, keys.LIST_TTL);
    return data;
  });
}

async function cachedProductDetail(id, load) {
  if (!id) return load();
  const scope = keys.detailVersion(id);
  const version = await getVersion(scope, keys.DETAIL_TTL);
  if (!version) return load();
  const key = keys.detailKey(id);
  const existing = await cache.get(key);
  if (existing?.epoch === version.epoch && existing.version === version.version) return existing.data;

  return loadOnce(`${key}:${version.epoch}:${version.version}`, async () => {
    const data = await load();
    await cache.set(key, { ...version, data }, keys.DETAIL_TTL);
    return data;
  });
}

async function invalidateProducts(ids = []) {
  if (!isEnabled()) return;
  const productIds = [...new Set(ids.map(String))];
  const targets = [keys.listVersion, ...productIds.flatMap(id => [keys.detailKey(id), keys.detailVersion(id)])];
  const deleted = await cache.del(targets);
  if (deleted === undefined) markInvalidationFailed();
}

async function invalidateAllProducts() {
  if (!isEnabled()) return;
  const result = await run("invalidate product cache", client => client.set(keys.productEpoch, randomUUID()));
  if (result !== "OK") markInvalidationFailed();
}

function markInvalidationFailed() {
  if (!needsRecovery) logger.warn("Product cache invalidation deferred until Redis is available");
  needsRecovery = true;
}

module.exports = { cachedProductList, cachedProductDetail, invalidateProducts, invalidateAllProducts, recoverProductCache };
