jest.mock("../../config/redis", () => ({ createConnection: jest.fn() }));
jest.mock("../../src/elasticsearch/catalogChanges", () => ({
  kinds: { products: "product" },
  watchCatalog: jest.fn(),
}));
jest.mock("node-cron", () => ({ schedule: jest.fn() }));
jest.mock("../../models/StockReservation", () => ({ find: jest.fn() }));

const { EventEmitter } = require("node:events");
const { createConnection } = require("../../config/redis");
const { startRedis, drainRedisBackground, closeRedis, run } = require("../../src/redis/client");
const { syncBatch } = require("../../src/elasticsearch/catalogSync");
const { watchCatalog } = require("../../src/elasticsearch/catalogChanges");
const cron = require("node-cron");
const StockReservation = require("../../models/StockReservation");
const { startReservationJob, stopReservationJob } = require("../../utils/expireReservations");

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("stops cron scheduling and waits for active reservation expiry", async () => {
  const work = deferred();
  const destroy = jest.fn();
  cron.schedule.mockReturnValue({ destroy });
  StockReservation.find.mockReturnValue({ select: () => work.promise });

  startReservationJob();
  const tick = cron.schedule.mock.calls[0][1];
  const active = tick();
  const drained = jest.fn();
  const stopped = stopReservationJob().then(drained);
  await tick();
  expect(destroy).toHaveBeenCalledTimes(1);
  expect(StockReservation.find).toHaveBeenCalledTimes(1);
  expect(drained).not.toHaveBeenCalled();
  work.resolve([]);
  await Promise.all([active, stopped]);
  expect(drained).toHaveBeenCalledTimes(1);
});

test("blocks Redis expiry work while keeping the primary available to admitted callbacks", async () => {
  const makeClient = () => Object.assign(new EventEmitter(), {
    isOpen: true, isReady: true, connect: jest.fn().mockResolvedValue(),
    close: jest.fn().mockResolvedValue(), withAbortSignal: jest.fn().mockReturnValue({}),
  });
  const primary = makeClient();
  const subscriber = makeClient();
  createConnection.mockReturnValueOnce(primary).mockReturnValueOnce(subscriber);
  let admit;
  startRedis({ url: "redis://127.0.0.1:6379", onExpiry: (_client, _db, callback) => { admit = callback; } });
  await new Promise(setImmediate);

  const work = deferred();
  const command = jest.fn().mockResolvedValue("ok");
  const active = admit(async () => {
    await work.promise;
    return run("fixture", command);
  });
  const draining = drainRedisBackground();
  const late = jest.fn();
  await admit(late);
  expect(late).not.toHaveBeenCalled();
  expect(createConnection.mock.calls[0][2]()).toBe(false);
  expect(primary.close).not.toHaveBeenCalled();
  work.resolve();
  await expect(active).resolves.toBe("ok");
  await draining;
  await Promise.all([closeRedis(), closeRedis()]);
  expect(primary.close).toHaveBeenCalledTimes(1);
  expect(subscriber.close).toHaveBeenCalledTimes(1);
});

test.each([true, false])("persists a catalog checkpoint on shutdown only if admitted indexing succeeds (%s)", async success => {
  const entered = deferred();
  const work = deferred();
  const stream = {
    tryNext: jest.fn().mockResolvedValue({ _id: "next", operationType: "insert", ns: { coll: "products" }, documentKey: { _id: "product" } }),
    close: jest.fn().mockResolvedValue(),
  };
  watchCatalog.mockReturnValue(stream);
  const checkpoints = { findOne: jest.fn().mockResolvedValue({ resumeToken: "previous" }), updateOne: jest.fn() };
  const controller = new AbortController();
  let close;
  const result = syncBatch({}, { collection: () => checkpoints }, "index", {
    signal: controller.signal,
    onStream: callback => { close = callback; },
    apply: () => { entered.resolve(); return work.promise; },
  });
  await entered.promise;
  controller.abort();
  await close();
  expect(checkpoints.updateOne).not.toHaveBeenCalled();
  if (success) {
    work.resolve();
    await result;
    expect(checkpoints.updateOne).toHaveBeenCalledWith({ _id: "index" }, { $set: { resumeToken: "next" } });
  } else {
    const failed = expect(result).rejects.toThrow("fixture");
    work.reject(new Error("fixture"));
    await failed;
    expect(checkpoints.updateOne).not.toHaveBeenCalled();
  }
  expect(stream.tryNext).toHaveBeenCalledTimes(1);
  expect(stream.close).toHaveBeenCalledTimes(1);
});

test("payment scheduler skips overlapping ticks and drains active reconciliation", async () => {
  const work = deferred();
  const reconcile = jest.spyOn(require("../../services/RazorpayReconciliation"), "reconcile")
    .mockReturnValue(work.promise);
  const { startPaymentJob, stopPaymentJob } = require("../../utils/paymentReconciliation");
  const destroy = jest.fn();
  cron.schedule.mockReturnValue({ destroy });
  startPaymentJob();
  const tick = cron.schedule.mock.calls.at(-1)[1];
  const running = tick();
  await tick();
  const drained = jest.fn();
  const stopped = stopPaymentJob().then(drained);
  await tick();
  expect(reconcile).toHaveBeenCalledTimes(1);
  expect(destroy).toHaveBeenCalledTimes(1);
  expect(drained).not.toHaveBeenCalled();
  work.resolve();
  await Promise.all([running, stopped]);
  expect(drained).toHaveBeenCalledTimes(1);
});
