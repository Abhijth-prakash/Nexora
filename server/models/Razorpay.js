const mongoose = require("mongoose");

const receipt = new mongoose.Schema({
  _id: String,
  event: String,
  completedAt: Date,
});

const refund = new mongoose.Schema({
  _id: String, // provider payment ID, one full source refund per unexpected capture
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
  amount: { type: Number, required: true },
  currency: String,
  reason: String,
  status: { type: String, enum: ["queued", "pending", "failed", "processed", "review"], default: "queued" },
  refundId: String,
  failedIds: [String],
  attempts: { type: Number, default: 0 },
  nextCheck: { type: Date, default: Date.now },
}, { timestamps: true });
refund.index({ nextCheck: 1 });
refund.index({ refundId: 1 }, { unique: true, partialFilterExpression: { refundId: { $type: "string" } } });

module.exports = {
  Receipt: mongoose.model("RazorpayEvent", receipt),
  SourceRefund: mongoose.model("RazorpayRefund", refund),
};
