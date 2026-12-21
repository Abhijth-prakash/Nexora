const { createHash } = require("node:crypto");
const Order = require("../models/Order");
const { SourceRefund, Receipt } = require("../models/Razorpay");
const provider = require("../config/razorpay");
const { RazorPay } = require("../config/config");
const Payment = require("./Paymentservice");
const logger = require("../utils/logger");
const { ConflictError, ValidationError } = require("../utils/errors");

const minute = 60000;
const keyFor = intent => createHash("sha256").update(intent.id + ":" + intent.failedIds.length).digest("hex").slice(0, 32);
const identifier = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

async function recordRefund(intent, refund) {
  if (!identifier(refund?.id) || refund.payment_id !== intent.id || refund.amount !== intent.amount ||
      refund.currency !== intent.currency || !["pending", "failed", "processed"].includes(refund.status) ||
      (intent.refundId && intent.refundId !== refund.id)) throw new ValidationError("Unexpected refund response");
  const failed = refund.status === "failed";
  const review = failed && intent.failedIds.length >= 2;
  const status = review ? "review" : refund.status;
  const updated = await SourceRefund.updateOne({
    _id: intent.id, status: { $nin: ["processed", "review"] },
    refundId: intent.refundId ?? null, failedIds: intent.failedIds,
  }, {
    $set: { status, refundId: failed && !review ? null : refund.id,
      nextCheck: review || status === "processed" ? null : new Date(Date.now() + (failed ? 10 : 2) * minute) },
    ...(failed && { $addToSet: { failedIds: refund.id } }),
  });
  if (review && updated.modifiedCount) logger.error("Source refund requires operator review");
}

// The SDK's header allowlist omits X-Refund-Idempotency. Use its authenticated transport.
// A timeout retries the identical operation. Only a definitive provider failure rotates the key.
async function checkRefund(intent) {
  let refund;
  if (intent.refundId) {
    refund = await provider.payments.fetchRefund(intent.id, intent.refundId);
  } else {
    const key = keyFor(intent);
    // A previous POST may have succeeded before its response was lost.
    if (intent.attempts > 1) {
      const { items } = await provider.payments.fetchMultipleRefund(intent.id, { count: 100 });
      const existing = items.find(item => item.receipt === key);
      if (existing) return recordRefund(intent, existing);
      if (items.length >= 100 || items.some(item => item.status !== "failed")) {
        throw new ConflictError("Unmatched provider refund requires reconciliation");
      }
    }
    const response = await provider.api.rq.post("/v1/payments/" + encodeURIComponent(intent.id) + "/refund",
      { amount: intent.amount, receipt: key }, { headers: { "X-Refund-Idempotency": key } });
    refund = response.data;
  }
  await recordRefund(intent, refund);
}

async function processEvent(event, eventId) {
  if (!identifier(eventId)) throw new ValidationError("Missing event identifier");
  if (await Receipt.exists({ _id: eventId })) return;
  const name = event?.event;
  if (["payment.captured", "payment.failed"].includes(name)) {
    const entity = event.payload?.payment?.entity;
    if (!identifier(entity?.id) || !identifier(entity.order_id)) throw new ValidationError("Invalid payment event");
    const order = await Order.findOne({ razorpayOrderId: entity.order_id });
    if (!order) throw new ConflictError("Unknown checkout");
    const payment = await provider.payments.fetch(entity.id);
    if (payment.id !== entity.id || payment.order_id !== order.razorpayOrderId)
      throw new ValidationError("Unrelated payment");
    if (payment.status === "captured") {
      await Payment.reconcileCaptures(order, [payment]);
    } else if (payment.status === "failed" && name === "payment.failed") {
      await Payment.reconcileOrder(order, entity.id);
    } else if (payment.status !== "refunded") {
      throw new ConflictError("Payment is unresolved");
    }
  } else if (["refund.processed", "refund.failed"].includes(name)) {
    const entity = event.payload?.refund?.entity;
    if (!identifier(entity?.id) || !identifier(entity.payment_id)) throw new ValidationError("Invalid refund event");
    const intent = await SourceRefund.findById(entity.payment_id);
    if (!intent) throw new ConflictError("Unknown source refund");
    if (!intent.failedIds.includes(entity.id) && intent.status !== "processed") {
      const refund = await provider.payments.fetchRefund(intent.id, entity.id);
      if (refund.id !== entity.id || (!intent.refundId && refund.receipt !== keyFor(intent)))
        throw new ValidationError("Unrelated refund");
      if (refund.status === "pending") throw new ConflictError("Refund is unresolved");
      await recordRefund(intent, refund);
    }
  } else return;

  // A crash before this write can replay only idempotent operations.
  await Receipt.updateOne({ _id: eventId }, { $setOnInsert: { event: name, completedAt: new Date() } }, { upsert: true });
}

async function reconcile(stopping = () => false) {
  const due = new Date();
  for (let i = 0; i < RazorPay.batch && !stopping(); i++) {
    const lease = new Date(Date.now() + 2 * minute);
    const intent = await SourceRefund.findOneAndUpdate({
      nextCheck: { $lte: due }, status: { $in: ["queued", "pending", "failed"] },
    }, { $set: { nextCheck: lease }, $inc: { attempts: 1 } }, { sort: { nextCheck: 1 }, returnDocument: "after" });
    if (intent) {
      try {
        await checkRefund(intent);
      } catch {
        await SourceRefund.updateOne({ _id: intent.id, nextCheck: lease }, {
          $set: { nextCheck: new Date(Date.now() + Math.min(60, 2 ** intent.attempts) * minute) },
        });
        logger.warn("Razorpay source refund deferred");
      }
    }
    if (stopping()) break;
    const order = await Order.findOneAndUpdate({
      razorpayOrderId: { $type: "string" },
      $or: [{ reconcileAt: { $lte: due } }, { reconcileAt: { $exists: false }, orderStatus: "payment_pending" }],
    }, { $set: { reconcileAt: lease } }, { timestamps: false, sort: { reconcileAt: 1 } });
    if (order) {
      try {
        const items = await Payment.reconcileOrder(order);
        const unresolved = items.some(p => !["captured", "failed", "refunded"].includes(p.status));
        const recent = Date.now() - order.createdAt.getTime() < 7 * 86400000;
        const next = unresolved || order.orderStatus === "payment_pending" ? lease :
          recent ? new Date(Date.now() + 60 * minute) : null;
        await Order.updateOne({ _id: order.id, reconcileAt: lease }, { $set: { reconcileAt: next } }, { timestamps: false });
      } catch {
        logger.warn("Razorpay payment reconciliation deferred");
      }
    }
    if (!intent && !order) break;
  }
}

module.exports = { reconcile, processEvent };
