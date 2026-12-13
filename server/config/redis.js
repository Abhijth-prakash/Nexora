const { createClient } = require("redis");
const logger = require("../utils/logger");

function createConnection(url, role) {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    commandsQueueMaxLength: 1000,
    socket: { connectTimeout: 1000 },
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
