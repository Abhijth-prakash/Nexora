const express = require("express");
const registerGracefulShutdown = require("./shutdown/gracefulShutdown");
const http = require("node:http");
const { once } = require("node:events");
const { mountGeneralRateLimit } = require("./middilewares/rateLimiter");
const { ErrorUtils } = require("./utils/errors");
const cookieParser = require("cookie-parser");
const initializeSocket = require("./config/socket");
const setupRoutes = require("./routes/index");
const mongodb = require("./config/db");
const config = require("./config/config");
const logger = require("./utils/logger");
const cors = require("cors");
const { errorHandler,notFound } = require("./middilewares/errorHandler");
const passport = require('passport')
require("./config/passport");
const {runSeeders} = require('./utils/seeder')
const { startReservationJob, expireReservations } = require("./utils/expireReservations");
const { startCatalogSync } = require("./src/elasticsearch/catalogSync");
const { startRedisIntegration } = require("./src/redis");



class Server {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.port = config.PORT;
    this.io = initializeSocket(this.server);
    this.app.locals.disconnectCustomerSession = this.io.disconnectCustomerSession;
  }

initialize() {
  this.app.use(
    cors({
      origin: config.CORS.ORIGIN,
      credentials: config.CORS.CREDENTIALS,
      methods: config.CORS.METHODS,
      allowedHeaders: config.CORS.ALLOWED_HEADERS,
      exposedHeaders: ["RateLimit", "RateLimit-Policy", "Retry-After"],
    })
  );

  mountGeneralRateLimit(this.app);
  this.app.use(require("./routes/razorpayWebhook"));
  this.app.use(express.json());

  this.app.use(cookieParser());

  this.app.use(passport.initialize());

  setupRoutes(this.app);

  this.app.use(notFound);
  this.app.use(errorHandler);
}

  async start() {
    await mongodb.connect();
    await runSeeders();
    startReservationJob();
    require("./utils/paymentReconciliation").startPaymentJob();
    startRedisIntegration(config.REDIS_URL, expireReservations);
    startCatalogSync();

    this.initialize();

    const listening = once(this.server, "listening");
    this.server.listen(this.port);
    await listening;
    logger.info(`server is running on http://localhost:${this.port}`);
  }
}

const server = new Server();

const startup = server.start();
registerGracefulShutdown({ app: server.app, server: server.server, io: server.io, startup });

startup.catch(error => {
  ErrorUtils.logError(error, logger, { operation: "startup" });
  process.exit(1);
});
