// Explicit connection only. Never infer a write target from the application's .env.
const mongoUrl = process.env.MongoUrl;
const mongoose = require("mongoose");
const Order = require("../models/Order");
const { Coupon, CouponRedemption } = require("../models/Coupon");
const CouponService = require("../services/CouponService");
const logger = require("../utils/logger");
const { ConflictError, NotFoundError } = require("../utils/errors");

async function releaseCancelledCoupon(code, apply = false) {
  return mongoose.connection.transaction(async session => {
    const coupon = await Coupon.findOne({ code }).session(session);
    if (!coupon) throw new NotFoundError("Coupon not found");
    const total = await CouponRedemption.countDocuments({ coupon: coupon._id }).session(session);
    if (total !== coupon.usedCount) throw new ConflictError("Counter mismatch requires manual review");

    const records = await CouponRedemption.aggregate([
      { $match: { coupon: coupon._id } },
      { $lookup: { from: Order.collection.name, localField: "order", foreignField: "_id", as: "purchase" } },
      { $unwind: "$purchase" },
      { $match: { "purchase.orderStatus": "cancelled", "purchase.coupon": coupon._id,
        $expr: { $eq: ["$purchase.user", "$user"] } } },
      { $project: { _id: "$order", user: 1, coupon: 1, orderStatus: "$purchase.orderStatus" } },
    ]).session(session);
    if (apply) {
      for (const order of records) {
        if (!await CouponService.releaseCancelledOrder(order, session)) {
          throw new ConflictError("Redemption changed during reconciliation");
        }
      }
    }
    return { dryRun: !apply, matched: records.length, usedCount: total - (apply ? records.length : 0) };
  });
}

async function main() {
  const [code, flag, ...extra] = process.argv.slice(2);
  if (!mongoUrl || !code || (flag && flag !== "--apply") || extra.length) {
    throw new Error("Set MongoUrl and supply a coupon code with optional --apply");
  }
  await mongoose.connect(mongoUrl, { autoCreate: false, autoIndex: false });
  try {
    const result = await releaseCancelledCoupon(code, flag === "--apply");
    logger.info("Cancelled coupon reconciliation", { code, ...result });
    console.log(JSON.stringify(result));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) main().catch(error => {
  logger.error("Coupon reconciliation failed", { error: error.name });
  process.exitCode = 1;
});

module.exports = { releaseCancelledCoupon };
