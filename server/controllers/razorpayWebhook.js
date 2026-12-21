const crypto = require("node:crypto");
const { RazorPay } = require("../config/config");
const { asyncHandler } = require("./baseController");
const { validSignature } = require("../services/Paymentservice");
const { processEvent } = require("../services/RazorpayReconciliation");
const logger = require("../utils/logger");

module.exports = asyncHandler(async (req, res) => {
  if (!RazorPay.webhookSecret) return res.sendStatus(503);
  if (!Buffer.isBuffer(req.body)) return res.sendStatus(400);
  const signature = crypto.createHmac("sha256", RazorPay.webhookSecret).update(req.body).digest("hex");
  if (!validSignature(signature, req.get("x-razorpay-signature"))) return res.sendStatus(401);
  let event;
  try {
    event = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.sendStatus(400);
  }
  try {
    await processEvent(event, req.get("x-razorpay-event-id"));
    return res.sendStatus(200);
  } catch (error) {
    logger.warn("Razorpay webhook was not completed");
    return res.sendStatus(error.statusCode === 400 ? 400 : 503);
  }
});
