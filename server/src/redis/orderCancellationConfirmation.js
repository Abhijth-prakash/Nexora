const { randomUUID } = require("node:crypto");
const { run } = require("./client");

const TTL_MS = 300_000;
const keyFor = ({ userId, conversationId }) => `nexora:ai:order-cancellation:${userId}:${conversationId}`;
const compareAndDelete = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

async function create(context, { orderId, reference, reason, amount, refund }) {
  const now = Date.now();
  const action = {
    orderId, reference, reason, amount, refund, userId: context.userId, conversationId: context.conversationId,
    epoch: context.epoch ?? null, actionId: randomUUID(), createdAt: now, expiresAt: now + TTL_MS,
  };
  const result = await run("create order cancellation confirmation", client =>
    client.set(keyFor(context), JSON.stringify(action), { NX: true, PX: TTL_MS }));
  return result === "OK" ? action : null;
}

async function read(context) {
  const raw = await run("read order cancellation confirmation", client => client.get(keyFor(context)));
  if (raw == null) return raw;
  const action = JSON.parse(raw);
  if (action.userId !== context.userId || action.conversationId !== context.conversationId) return null;
  return { action, raw };
}

async function consume(context, pending) {
  const result = await run("consume order cancellation confirmation", client =>
    client.eval(compareAndDelete, { keys: [keyFor(context)], arguments: [pending.raw] }));
  return result === 1;
}

module.exports = { create, read, consume };
