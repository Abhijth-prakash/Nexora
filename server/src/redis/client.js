const { createConnection } = require("../../config/redis");
const logger = require("../../utils/logger");

let client;
let subscriber;
let enabled = false;
let draining = false;
let closeTask;
const background = new Set();
const commands = new Set();

async function track(pending, work) {
  pending.add(work);
  try {
    return await work;
  } finally {
    pending.delete(work);
  }
}

function admit(callback) {
  if (draining) return Promise.resolve();
  return track(background, Promise.resolve().then(callback));
}

const COMMAND_TIMEOUT_MS = 150;

function startRedis({ url, onReady, onExpiry }) {
  if (draining || enabled || !url) return;
  enabled = true;

  try {
    const database = Number(new URL(url).pathname.slice(1) || 0);
    client = createConnection(url, "commands", () => !draining);
    client.on("ready", () => { void admit(onReady).catch(() => logger.warn("Redis ready callback failed")); });

    void client.connect().catch(() => logger.warn("Redis could not connect"));

    const expiryClient = createConnection(url, "reservation expiry", () => !draining);
    subscriber = expiryClient;
    void expiryClient.connect()
      .then(() => admit(() => onExpiry(expiryClient, database, admit)))
      .catch(() => {
        if (draining || subscriber !== expiryClient) return;
        if (expiryClient.isOpen) expiryClient.destroy();
        logger.warn("Redis expiry subscription unavailable");
      });
  } catch {
    logger.warn("Redis connection configuration is invalid");
  }
}

async function run(operation, action) {
  if (!client?.isReady) return undefined;
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      track(commands, action(client.withAbortSignal(controller.signal))),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Redis command timeout"));
        }, COMMAND_TIMEOUT_MS);
      }),
    ]);
  } catch {
    logger.debug("Redis operation failed", { operation });
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

const isEnabled = () => enabled;

function stopRedis() {
  if (subscriber?.isOpen) subscriber.destroy();
  if (client?.isOpen) client.destroy();
  subscriber = undefined;
  client = undefined;
  enabled = false;
}

async function drainRedisBackground(report = () => {}) {
  if (draining) {
    await Promise.allSettled([...background]);
    return;
  }
  draining = true;
  const activeCount = background.size;
  report("info", subscriber
    ? "Redis expiry callbacks stopped accepting new work."
    : "Redis expiry shutdown skipped. Subscriber was never initialized.", { activeCount });
  // Cancel any retry already sleeping inside node-redis. Ready clients remain usable.
  const stopped = await Promise.allSettled(redisConnections().map(async ([role, connection]) => {
    if (!connection?.isOpen || connection.isReady) return;
    try {
      connection.destroy();
      report("info", `Redis ${role} reconnect attempt canceled.`, { resource: `Redis ${role}` });
    } catch (error) {
      report("error", `Failed to cancel Redis ${role} reconnect attempt.`, { resource: `Redis ${role}` }, error);
      throw error;
    }
  }));
  await Promise.allSettled([...background]);
  if (subscriber || activeCount) {
    report("info", "All active Redis callbacks completed.", { activeCount });
  }
  if (stopped.some(result => result.status === "rejected")) {
    throw new Error("Redis reconnect cleanup failed");
  }
}

function redisConnections() {
  return [["subscriber", subscriber], ["primary connection", client]];
}

function closeRedis(report = () => {}) {
  return closeTask ??= (async () => {
    await drainRedisBackground();
    await Promise.allSettled([...commands]);
    const results = await Promise.allSettled(redisConnections().map(async ([role, connection]) => {
      const metadata = { resource: `Redis ${role}` };
      if (!connection?.isOpen) {
        report("info", `Redis ${role} close skipped. ${connection ? "Connection already closed." : "Connection was never initialized."}`, metadata);
        return;
      }
      try {
        if (connection.isReady) await connection.close();
        else connection.destroy();
        report("info", `Redis ${role} disconnected successfully.`, metadata);
      } catch (error) {
        report("error", `Failed to disconnect Redis ${role}.`, metadata, error);
        throw error;
      }
    }));
    subscriber = undefined;
    client = undefined;
    enabled = false;
    if (results.some(result => result.status === "rejected")) {
      throw new Error("Redis connection cleanup failed");
    }
  })();
}

module.exports = { startRedis, run, isEnabled, stopRedis, drainRedisBackground, closeRedis };
