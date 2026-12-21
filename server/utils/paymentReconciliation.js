const cron = require("node-cron");
const { reconcile } = require("../services/RazorpayReconciliation");
const logger = require("./logger");

let job, running;
let stopping = false;

function startPaymentJob() {
  if (job || stopping) return;
  job = cron.schedule("* * * * *", async () => {
    if (running || stopping) return;
    running = reconcile(() => stopping).catch(() => logger.error("Payment reconciliation failed"));
    try { await running; } finally { running = undefined; }
  });
}

async function stopPaymentJob() {
  stopping = true;
  await job?.destroy();
  await running;
}

module.exports = { startPaymentJob, stopPaymentJob };
