const { createClient, SocketTimeoutError } = require("redis");
const logger = require("../utils/logger");

function createConnection(url, role, canReconnect = () => true) {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    commandsQueueMaxLength: 1000,
    socket: {
      connectTimeout: 1000,
      reconnectStrategy: (retries, cause) => canReconnect() && !(cause instanceof SocketTimeoutError)
        ? Math.min(2 ** retries * 50, 2000) + Math.floor(Math.random() * 200)
        : false,
    },
  });

  let reported = false;
  client.on("error", () => {
    if (!reported) logger.warn("Redis connection unavailable", { role });
    reported = true;
  });
  client.on("ready", () => {
    reported = false;
    logger.info("Redis connection ready", { role });
  });
  return client;
}

module.exports = { createConnection };
