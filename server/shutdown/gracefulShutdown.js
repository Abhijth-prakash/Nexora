const { once } = require("node:events");
const mongoose = require("mongoose");
const { ApiResponse } = require("../utils/response");
const { ServiceUnavailableError } = require("../utils/errors");
const { stopPaymentJob } = require("../utils/paymentReconciliation");
const { stopReservationJob } = require("../utils/expireReservations");
const { stopCatalogSync } = require("../src/elasticsearch/catalogSync");
const logger = require("../utils/logger");
const { drainRedisBackground, closeRedis } = require("../src/redis/client");
const { closeClient } = require("../src/elasticsearch/client");

function registerGracefulShutdown({ app, server, io, startup }) {
  const timeoutMs = Number(process.env.SHUTDOWN_TIMEOUT_MS ?? 30_000);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new Error("SHUTDOWN_TIMEOUT_MS must be a positive integer within the Node.js timer range");
  }

  let shutdownSignal;
  let flushing = false;
  let activeRequests = 0;
  app.use((_request, response, next) => {
    if (!shutdownSignal) return next();
    response.set("Connection", "close");
    return ApiResponse.error(response, new ServiceUnavailableError());
  });

  server.on("request", (_request, response) => {
    activeRequests += 1;
    response.once("close", () => { activeRequests -= 1; });
    response.once("finish", () => {
      if (shutdownSignal) setImmediate(() => server.closeIdleConnections());
    });
  });

  async function shutdown(signal) {
    if (shutdownSignal) {
      if (!flushing) logger.warn("Shutdown already in progress. Duplicate signal ignored.", {
        signal, shutdownSignal,
      });
      return;
    }

    shutdownSignal = signal;
    const started = performance.now();
    logger.info(`${signal} received. Initiating graceful shutdown.`, { signal });
    logger.info("Graceful shutdown started.", { signal, timeoutMs });

    let failed = false;
    const deadline = setTimeout(() => {
      if (!flushing) logger.warn("Graceful shutdown deadline exceeded.", {
        signal, timeoutMs, durationMs: Math.round(performance.now() - started),
      });
      process.stderr.write("Nexora graceful shutdown deadline exceeded\n");
      process.exit(1);
    }, timeoutMs);

    async function cleanup(resource, failureMessage, close) {
      const operationStarted = performance.now();
      let reportedError = false;
      const report = (level, message, metadata = {}, error) => {
        if (level === "error") {
          failed = true;
          reportedError = true;
        }
        // Keep code locations while excluding provider messages and payloads.
        const detail = error?.cause ?? error;
        const stack = typeof detail?.stack === "string"
          ? detail.stack.split("\n").slice(1).filter(frame =>
            /^\s*at (?:[\w.$<> ]+ \()?(?:node:|\/)[\w./:@-]+:\d+:\d+\)?$/.test(frame)
          ).join("\n") || undefined
          : undefined;
        const code = typeof detail?.code === "string" && /^[A-Z0-9_]{1,40}$/.test(detail.code)
          ? detail.code : Number.isSafeInteger(detail?.code) ? detail.code : undefined;
        logger[level](message, {
          signal, resource,
          durationMs: Math.round(performance.now() - operationStarted),
          ...metadata, ...(error && { code, stack }),
        });
      };
      try {
        await close(report);
      } catch (error) {
        if (!reportedError) report("error", failureMessage, {}, error);
      }
    }

    const drained = [
      cleanup("HTTP", "Failed to close HTTP server.", async report => {
        // A signal during startup can arrive before listen(). Close once startup settles.
        if (!server.listening) await startup;
        if (!server.listening) {
          report("info", "HTTP server shutdown skipped. Server was never listening.");
          return;
        }
        const activeCount = activeRequests;
        await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          report("info", "HTTP server stopped accepting new connections.", { activeCount });
          server.closeIdleConnections();
        });
        report("info", "All active HTTP requests completed.", { activeCount });
        report("info", "HTTP server closed successfully.");
      }),
      cleanup("Socket.IO", "Failed to close Socket.IO server.", report => io.drainForShutdown(report)),
      cleanup("reservation scheduler", "Failed to stop reservation expiry cron job.", stopReservationJob),
      cleanup("payment scheduler", "Failed to drain payment reconciliation.", stopPaymentJob),
      cleanup("Redis background work", "Failed to stop Redis background work.", drainRedisBackground),
      cleanup("catalog sync", "Failed to stop Elasticsearch catalog synchronization.", stopCatalogSync),
    ];
    logger.info("Waiting for active operations to complete.", { signal, activeHttpRequests: activeRequests });
    await Promise.all(drained);

    await Promise.all([
      cleanup("Redis", "Failed to close Redis connections.", closeRedis),
      cleanup("Elasticsearch", "Failed to close Elasticsearch client.", async report => {
        if (await closeClient()) report("info", "Elasticsearch client disconnected successfully.");
        else report("info", "Elasticsearch client shutdown skipped. Client was never initialized.");
      }),
    ]);
    await cleanup("MongoDB", "Failed to disconnect MongoDB.", async report => {
      const wasDisconnected = mongoose.connections?.every(connection => connection.readyState === 0);
      await mongoose.disconnect();
      report("info", wasDisconnected
        ? "MongoDB shutdown skipped. No open connections."
        : "MongoDB disconnected successfully.");
    });

    const durationMs = Math.round(performance.now() - started);
    logger[failed ? "error" : "info"](
      failed ? "Graceful shutdown completed with errors." : "Graceful shutdown completed successfully.",
      { signal, durationMs }
    );
    logger.info("Flushing Winston logs before process exit.", { signal, durationMs });
    flushing = true;
    try {
      // Observe file completion before Winston ends and unpipes its transports.
      const files = logger.transports.filter(transport => transport.logStream)
        .map(transport => once(transport.logStream, "finish"));
      const flushed = once(logger, "finish").then(() => logger.close());
      logger.end();
      await Promise.all([flushed, ...files]);
      await new Promise((resolve, reject) => {
        process.stdout.write("", error => error ? reject(error) : resolve());
      });
    } catch {
      failed = true;
      process.stderr.write("Nexora could not flush shutdown logs\n");
    } finally {
      clearTimeout(deadline);
    }
    process.exit(failed ? 1 : 0);
  }

  process.on("SIGINT", () => { void shutdown("SIGINT"); });
  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
}

module.exports = registerGracefulShutdown;
