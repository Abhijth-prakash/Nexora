const { createConnection } = require("../../config/redis");
const logger = require("../../utils/logger");

let client;
let subscriber;
let enabled = false;
const COMMAND_TIMEOUT_MS = 150;

function startRedis({ url, onReady, onExpiry }) {
  if (enabled || !url) return;
  enabled = true;

  try {
    const database = Number(new URL(url).pathname.slice(1) || 0);
    client = createConnection(url, "commands");
    client.on("ready", () => { void onReady(); });

    void client.connect().catch(() => logger.warn("Redis could not connect"));

    const expiryClient = createConnection(url, "reservation expiry");
    subscriber = expiryClient;
    void expiryClient.connect()
      .then(() => onExpiry(expiryClient, database))
      .catch(() => {
        if (subscriber !== expiryClient) return;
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
      action(client.withAbortSignal(controller.signal)),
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

module.exports = { startRedis, run, isEnabled, stopRedis };
