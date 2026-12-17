const { RESERVATION_TTL } = require("./keys");
const { startRedis } = require("./client");
const productCache = require("./productCache");
const reservationCache = require("./reservationCache");

function startRedisIntegration(url, expireReservations) {
  startRedis({
    url,
    onReady: productCache.recoverProductCache,
    onExpiry: (subscriber, database, admit) =>
      reservationCache.listenForReservationExpiry(subscriber, database, scope =>
        admit(() => expireReservations(scope))),
  });
}

module.exports = { startRedisIntegration, RESERVATION_TTL, ...productCache, ...reservationCache };
