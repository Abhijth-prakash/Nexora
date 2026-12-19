// Run with a read-only MongoUrl explicitly supplied in the environment.
// This script never loads .env, builds indexes, or repairs records.
const mongoose = require("mongoose");
const Order = require("../models/Order");

function inconsistentCodOrders() {
  return Order.find({
    $or: [
      {
        orderStatus: { $in: ["delivered", "return_requested", "returned"] },
        paymentStatus: { $in: ["cod", "pending", "failed"] },
        $or: [{ paymentMethod: "cod" }, { paymentStatus: "cod" }],
      },
      {
        paymentMethod: "cod",
        paymentStatus: "paid",
        orderStatus: { $in: ["payment_pending", "confirmed", "shipped", "out_for_delivery", "cancelled"] },
      },
    ],
  }).select("_id orderStatus paymentStatus paymentMethod").lean();
}

async function audit() {
  if (!process.env.MongoUrl) throw new Error("Set MongoUrl to an authorized read-only database");
  await mongoose.connect(process.env.MongoUrl, { autoCreate: false, autoIndex: false });
  try {
    let count = 0;
    for await (const order of inconsistentCodOrders().cursor()) {
      console.log(JSON.stringify(order));
      count++;
    }
    console.log(`COD orders requiring review: ${count}`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) audit().catch(() => {
  console.error("COD audit failed. Check the read-only MongoUrl and database access.");
  process.exitCode = 1;
});

module.exports = { inconsistentCodOrders };
