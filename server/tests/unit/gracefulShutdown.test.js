jest.mock("../../utils/paymentReconciliation", () => ({ stopPaymentJob: jest.fn() }));
jest.mock("mongoose", () => ({ disconnect: jest.fn() }));
jest.mock("../../utils/expireReservations", () => ({ stopReservationJob: jest.fn() }));
jest.mock("../../src/elasticsearch/catalogSync", () => ({ stopCatalogSync: jest.fn() }));
jest.mock("../../src/elasticsearch/client", () => ({ closeClient: jest.fn() }));
jest.mock("../../src/redis/client", () => ({ drainRedisBackground: jest.fn(), closeRedis: jest.fn() }));
jest.mock("../../utils/logger", () => {
  const logger = new (require("node:events").EventEmitter)();
  return Object.assign(logger, {
    info: jest.fn(), warn: jest.fn(), error: jest.fn(), transports: [], close: jest.fn(),
    end: jest.fn(() => logger.emit("finish")),
  });
});

const mongo = require("mongoose");
const logger = require("../../utils/logger");
const { closeRedis } = require("../../src/redis/client");
const { closeClient } = require("../../src/elasticsearch/client");
const register = require("../../shutdown/gracefulShutdown");

function fixture() {
  // Jest's default reporter drops write callbacks. Model Node's async flush
  // for the shutdown barrier while forwarding ordinary reporter output.
  const write = process.stdout.write.bind(process.stdout);
  jest.spyOn(process.stdout, "write").mockImplementation((chunk, ...args) => {
    const callback = args.at(-1);
    if (chunk !== "" || typeof callback !== "function") return write(chunk, ...args);
    process.nextTick(callback);
    return true;
  });
  const listeners = {};
  const on = process.on.bind(process);
  jest.spyOn(process, "on").mockImplementation((event, listener) => {
    if (event === "SIGINT" || event === "SIGTERM") listeners[event] = listener;
    else on(event, listener);
    return process;
  });
  let exit;
  const exited = new Promise(resolve => { exit = resolve; });
  jest.spyOn(process, "exit").mockImplementation(exit);
  let finishHttp;
  const server = {
    listening: true, on: jest.fn(), closeIdleConnections: jest.fn(),
    close: jest.fn(callback => { finishHttp = callback; }),
  };
  const app = { use: jest.fn() };
  const io = { drainForShutdown: jest.fn() };
  register({ app, server, io });
  return { listeners, app, server, io, exited, finishHttp: () => finishHttp() };
}

test.each(["SIGINT", "SIGTERM"])("%s blocks new work, drains once, then closes dependencies and flushes", async signal => {
  const { listeners, app, server, io, exited, finishHttp } = fixture();
  const order = [];
  closeRedis.mockImplementation(() => order.push("redis"));
  closeClient.mockImplementation(() => order.push("elastic"));
  mongo.disconnect.mockImplementation(() => order.push("mongo"));
  let finishSocket;
  io.drainForShutdown.mockReturnValue(new Promise(resolve => { finishSocket = resolve; }));

  const guard = app.use.mock.calls[0][0];
  const next = jest.fn();
  guard({}, {}, next);
  expect(next).toHaveBeenCalledTimes(1);

  listeners[signal]();
  listeners[signal === "SIGINT" ? "SIGTERM" : "SIGINT"]();
  await new Promise(setImmediate);
  const response = { set: jest.fn(), locals: {}, status: jest.fn().mockReturnThis(), json: jest.fn() };
  guard({}, response, next);
  expect(response.status).toHaveBeenCalledWith(503);
  expect(next).toHaveBeenCalledTimes(1);
  expect(server.close).toHaveBeenCalledTimes(1);
  expect(io.drainForShutdown).toHaveBeenCalledTimes(1);
  finishHttp();
  await new Promise(setImmediate);
  expect(order).toEqual([]);
  finishSocket();

  await expect(exited).resolves.toBe(0);
  expect(order).toEqual(["redis", "elastic", "mongo"]);
  expect(logger.close).toHaveBeenCalledTimes(1);
  expect(process.stdout.write).toHaveBeenCalledWith("", expect.any(Function));
  expect(logger.warn).toHaveBeenCalledWith("Shutdown already in progress. Duplicate signal ignored.", {
    signal: signal === "SIGINT" ? "SIGTERM" : "SIGINT", shutdownSignal: signal,
  });
  const messages = logger.info.mock.calls.map(([message]) => message);
  expect(messages.slice(0, 2)).toEqual([
    `${signal} received. Initiating graceful shutdown.`,
    "Graceful shutdown started.",
  ]);
  expect(messages.indexOf("HTTP server stopped accepting new connections."))
    .toBeLessThan(messages.indexOf("HTTP server closed successfully."));
  expect(messages.at(-1)).toBe("Flushing Winston logs before process exit.");
});

test("a failing cleanup hook does not prevent the remaining resources from closing", async () => {
  const { listeners, exited, finishHttp } = fixture();
  const failure = Object.assign(new Error("redis://user:secret@example.test"), { code: "ECONNRESET" });
  closeRedis.mockImplementationOnce(report => {
    report("error", "Failed to disconnect Redis subscriber.", { resource: "Redis subscriber" }, failure);
    throw failure;
  });
  listeners.SIGTERM();
  await new Promise(setImmediate);
  finishHttp();
  await expect(exited).resolves.toBe(1);
  expect(closeClient).toHaveBeenCalledTimes(1);
  expect(mongo.disconnect).toHaveBeenCalledTimes(1);
  expect(logger.error).toHaveBeenCalledWith("Failed to disconnect Redis subscriber.", expect.objectContaining({
    signal: "SIGTERM", resource: "Redis subscriber", code: "ECONNRESET", stack: expect.stringContaining(" at "),
  }));
  expect(JSON.stringify(logger.error.mock.calls)).not.toContain("secret");
  expect(logger.error.mock.calls.map(([message]) => message)).toEqual([
    "Failed to disconnect Redis subscriber.", "Graceful shutdown completed with errors.",
  ]);
});

test("an outstanding operation hits the overall shutdown deadline", async () => {
  jest.useFakeTimers();
  try {
    const { listeners, exited } = fixture();
    const stderr = process.stderr.write.bind(process.stderr);
    jest.spyOn(process.stderr, "write").mockImplementation((chunk, ...args) =>
      chunk === "Nexora graceful shutdown deadline exceeded\n" ? true : stderr(chunk, ...args));
    listeners.SIGTERM();
    await jest.advanceTimersByTimeAsync(30_000);
    await expect(exited).resolves.toBe(1);
    expect(mongo.disconnect).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});
