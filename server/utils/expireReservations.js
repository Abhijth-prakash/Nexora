const cron = require("node-cron");
const StockReservation = require("../models/StockReservation");
const OrderService = require("../services/Orderservice");
const logger = require("./logger");

const expireReservations = async (scope) => {
  try {
    const reservations = await StockReservation.find({
      ...(scope && { user: scope.userId, "items.product": scope.productId }),
      status: "reserved",
      expiresAt: { $lte: new Date() },
    }).select("_id");

    for (const reservation of reservations) {
      await OrderService.expireReservation(reservation._id);
    }

    if (reservations.length) {
      logger.info("Reservation expiry job completed", {
        expiredCount: reservations.length,
      });
    }
  } catch (error) {
    logger.error("Expired reservation job failed", { error });
  }
};

let job;
let stopping = false;
const active = new Set();

const startReservationJob = () => {
  if (job || stopping) return;
  job = cron.schedule("* * * * *", async () => {
    if (stopping) return;
    const work = expireReservations();
    active.add(work);
    try {
      await work;
    } finally {
      active.delete(work);
    }
  });
  logger.info("Reservation expiry job scheduled");
};

async function stopReservationJob(report = () => {}) {
  stopping = true;
  const activeCount = active.size;
  if (!job) {
    report("info", "Reservation expiry cron shutdown skipped. Job was never scheduled.");
    return;
  }
  try {
    await job.destroy();
    report("info", "Reservation expiry cron job stopped.", { activeCount });
  } finally {
    await Promise.allSettled([...active]);
    report("info", "All active reservation expiry operations completed.", { activeCount });
    job = undefined;
  }
}

module.exports = { startReservationJob, stopReservationJob, expireReservations };