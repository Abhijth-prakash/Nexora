const express = require("express");
const { rateLimit } = require("express-rate-limit");
const webhook = require("../controllers/razorpayWebhook");
const router = express.Router();

router.post("/api/webhooks/razorpay",
  rateLimit({ windowMs: 60000, limit: 1200, standardHeaders: true, legacyHeaders: false }),
  express.raw({ type: "application/json", limit: "256kb", inflate: false }), webhook);

module.exports = router;
