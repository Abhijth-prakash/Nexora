const LIST_TTL = 300;
const DETAIL_TTL = 600;
const RESERVATION_TTL = 600;
const productEpoch = "products:epoch";
const listVersion = "products:list:version";
const reservationPrefix = "reservation:";

const normalizeId = id => String(id).toLowerCase();
const detailKey = id => `products:detail:v2:${normalizeId(id)}`;
const detailVersion = id => `${detailKey(id)}:version`;

function listKey(epoch, version, query) {
  const params = new URLSearchParams();
  for (const name of Object.keys(query).sort()) {
    if (query[name] !== undefined) params.set(name, query[name]);
  }
  return `products:list:v2:${epoch}:${version}:${params}`;
}

const reservationKey = (productId, userId) =>
  `${reservationPrefix}${normalizeId(productId)}:${normalizeId(userId)}`;
const expiredChannel = database => `__keyevent@${database}__:expired`;

function parseReservationKey(key) {
  if (!key.startsWith(reservationPrefix)) return null;
  const [productId, userId, extra] = key.slice(reservationPrefix.length).split(":");
  const objectId = /^[a-f\d]{24}$/i;
  if (extra !== undefined || !objectId.test(productId) || !objectId.test(userId)) return null;
  return { productId, userId };
}

module.exports = {
  LIST_TTL, DETAIL_TTL, RESERVATION_TTL,
  productEpoch, listVersion, detailKey, detailVersion, listKey,
  reservationKey, parseReservationKey, expiredChannel,
};
