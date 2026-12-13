const StockReservation = require("../../models/StockReservation");
const logger = require("../../utils/logger");
const cache = require("./cache");
const { isEnabled, run } = require("./client");
const { RESERVATION_TTL, reservationKey, parseReservationKey, expiredChannel } = require("./keys");

const removeMatchingMirror = `
  local value = redis.call('GET', KEYS[1])
  if value and cjson.decode(value).reservationId == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

function reservationProductIds(items) {
  return [...new Set(items.map(item => String(item.product)))];
}

async function mirrorReservation({ _id, user, items, expiresAt }) {
  if (!isEnabled()) return;
  const now = Date.now();
  const expireAt = Math.min(expiresAt.getTime(), now + RESERVATION_TTL * 1000);
  if (expireAt <= now) return;
  const value = JSON.stringify({ reservationId: String(_id), expiresAt: expireAt });
  await Promise.all(reservationProductIds(items).map(id =>
    run("mirror reservation", client => client.set(reservationKey(id, user), value, {
      PXAT: expireAt,
    }))
  ));
}

async function removeReservationMirror(reservation, items = reservation?.items) {
  if (!reservation || !isEnabled()) return;
  await Promise.all(reservationProductIds(items).map(id =>
    run("remove reservation mirror", client => client.eval(removeMatchingMirror, {
      keys: [reservationKey(id, reservation.user)],
      arguments: [String(reservation._id)],
    }))
  ));
}

async function getReservationHint(productId, userId) {
  const mirror = await cache.get(reservationKey(productId, userId));
  const now = Date.now();
  if (mirror?.expiresAt > now) {
    return {
      reservationId: mirror.reservationId,
      expiresAt: new Date(mirror.expiresAt),
      remainingSeconds: Math.ceil((mirror.expiresAt - now) / 1000),
    };
  }

  const reservation = await StockReservation.findOne({
    user: userId,
    "items.product": productId,
    status: "reserved",
    expiresAt: { $gt: new Date() },
  }).select("_id expiresAt").lean();
  if (!reservation) return null;
  return {
    reservationId: String(reservation._id),
    expiresAt: reservation.expiresAt,
    remainingSeconds: Math.max(0, Math.ceil((reservation.expiresAt.getTime() - Date.now()) / 1000)),
  };
}

function listenForReservationExpiry(subscriber, database, expireReservations) {
  return subscriber.subscribe(expiredChannel(database), key => {
    const reservation = parseReservationKey(key);
    if (!reservation) return;
    void expireReservations(reservation).catch(() => logger.warn("Redis reservation expiry handler failed"));
  });
}

module.exports = { mirrorReservation, removeReservationMirror, getReservationHint, listenForReservationExpiry, reservationProductIds };
