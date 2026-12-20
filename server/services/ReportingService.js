const Order = require("../models/Order");
const User = require("../models/User");
const Product = require("../models/Product");
const Wallet = require("../models/Wallet");
const Return = require("../models/Return");
const { Category } = require("../models/Category");
const { ValidationError } = require("../utils/errors");
const logger = require("../utils/logger");

const DAY = 86400000;
const ZONE = "Asia/Kolkata";
const LOW_STOCK = 10;
const key = date => new Date(date).toISOString().slice(0, 10);
const countIf = condition => ({ $sum: { $cond: [condition, 1, 0] } });
// Round nonnegative amounts half up, matching the checkout allocation rule.
const paise = field => ({ $toLong: { $add: [
  { $multiply: [{ $toDecimal: { $ifNull: [field, 0] } }, 100] }, 0.5,
] } });
const rupees = value => value / 100;

function period(start, end) {
  if (start === undefined && end === undefined) return null;
  const valid = day => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && key(day) === day;
  if (!valid(start) || !valid(end) || start > end || end > new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date())) {
    throw new ValidationError("Choose valid dates in order, ending no later than today (IST).");
  }
  const from = new Date(start + "T00:00:00+05:30");
  const until = new Date(Date.parse(end + "T00:00:00+05:30") + DAY);
  return { start, end, from, until, previous: new Date(from.getTime() - (until - from)) };
}

// Orders are the sale ledger. Only completed, order-linked refund credits can
// reconcile it. Never add wallet debits or top-ups to the order total.
function financialStages() {
  const completed = path => ({ $cond: [
    { $eq: [path + ".status", "completed"] }, paise(path + ".amount"), 0,
  ] });
  const terminal = { $in: ["$orderStatus", ["cancelled", "returned"]] };
  const missingPartial = { $and: [{ $eq: ["$paymentStatus", "partially_refunded"] }, { $eq: ["$evidence", 0] }] };
  const delivered = { $in: ["$orderStatus", ["delivered", "return_requested", "returned"]] };
  const cod = { $eq: ["$paymentMethod", "cod"] };
  return [
    { $lookup: {
      from: Wallet.collection.name, localField: "user", foreignField: "user", let: { order: "$_id" },
      pipeline: [
        { $project: { credits: { $filter: { input: "$transactions", as: "t", cond: { $and: [
          { $eq: ["$$t.order", "$$order"] }, { $eq: ["$$t.type", "credit"] },
          { $in: ["$$t.reason", ["refund", "order_return_refund"]] },
        ] } } } } },
        { $unwind: "$credits" },
        // WalletService allows one refund per order/item, plus the return refund.
        { $group: { _id: { reason: "$credits.reason", item: "$credits.item" },
          amount: { $max: paise("$credits.amount") }, entries: { $sum: 1 } } },
        { $group: { _id: null, amount: { $sum: "$amount" }, duplicates: { $max: "$entries" } } },
      ], as: "ledger",
    } },
    { $lookup: {
      from: Return.collection.name, localField: "return", foreignField: "_id", let: { order: "$_id" },
      pipeline: [{ $match: { $expr: { $eq: ["$order", "$$order"] } } },
        { $project: { amount: completed("$refund") } }], as: "returns",
    } },
    { $set: {
      gross: paise("$subtotal"), discounts: paise("$discountAmount"), collected: paise("$totalAmount"),
      credit: { $ifNull: [{ $first: "$ledger.amount" }, 0] },
      recorded: { $max: [paise("$refundedAmount"), { $add: [
        completed("$cancelRefund"), { $sum: { $map: { input: "$items", as: "i", in: completed("$$i.refund") } } },
      ] }] },
      returnCredit: { $ifNull: [{ $first: "$returns.amount" }, 0] },
      paid: { $and: [
        { $in: ["$paymentStatus", ["paid", "partially_refunded", "refunded"]] },
        { $ne: ["$orderStatus", "payment_pending"] },
        { $or: [{ $in: ["$paymentMethod", ["wallet", "razorpay"]] }, { $and: [cod, delivered] }] },
      ] },
      units: { $sum: { $map: { input: "$items", as: "i", in: {
        $cond: [{ $in: ["$$i.status", ["cancelled", "returned"]] }, 0, "$$i.quantity"],
      } } } },
    } },
    { $set: {
      // The same refund can appear in multiple stores. Compare cumulative evidence, never sum copies.
      evidence: { $max: ["$credit", "$recorded", "$returnCredit"] },
      // Checkout stores no separate shipping field. Use the same residual as PaymentOrderSummary.
      delivery: { $max: [0, { $subtract: ["$collected", { $subtract: ["$gross", "$discounts"] }] }] },
    } },
    { $set: {
      refunds: { $cond: [{ $eq: ["$paymentStatus", "refunded"] }, "$collected", { $min: ["$collected", "$evidence"] }] },
      issue: { $switch: { branches: [
        { case: { $and: [cod, delivered, { $not: ["$paid"] }] }, then: "COD delivery without recorded collection" },
        { case: { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $not: ["$paid"] }] }, then: "Payment and fulfillment disagree" },
        { case: { $gt: [{ $first: "$ledger.duplicates" }, 1] }, then: "Duplicate wallet refund" },
        { case: { $gt: ["$evidence", "$collected"] }, then: "Refund exceeds order total" },
        { case: { $and: [{ $gt: ["$credit", 0] }, { $ne: ["$credit", { $max: ["$recorded", "$returnCredit"] }] }] }, then: "Refund records disagree" },
        { case: { $and: ["$paid", { $or: [terminal, { $eq: ["$paymentStatus", "refunded"] }] }, { $lt: ["$evidence", "$collected"] }] }, then: "Missing full refund evidence" },
        { case: missingPartial, then: "Missing partial refund amount" },
        { case: { $ne: ["$collected", { $add: [{ $subtract: ["$gross", "$discounts"] }, "$delivery"] }] }, then: "Order amounts disagree" },
      ], default: null } },
    } },
    { $project: {
      user: 1, paymentMethod: 1, paymentStatus: 1, orderStatus: 1, date: 1, createdAt: 1, issue: 1,
      units: 1, gross: 1, discounts: 1, delivery: 1, collected: 1, refunds: 1, paid: 1,
      itemCount: { $size: "$items" },
      net: { $cond: [{ $or: [terminal, missingPartial] }, 0, { $subtract: ["$collected", "$refunds"] }] },
    } },
  ];
}

const amounts = ["gross", "discounts", "delivery", "collected", "refunds", "net"];
const totals = {
  ...Object.fromEntries(amounts.map(field => [field, { $sum: "$" + field }])),
  orders: countIf({ $gt: ["$net", 0] }),
  units: { $sum: { $cond: [{ $gt: ["$net", 0] }, "$units", 0] } },
  netSales: { $sum: { $max: [0, { $subtract: ["$net", "$delivery"] }] } },
};

function summary(row = {}) {
  const { orders = 0, units = 0, net = 0, collected = 0, refunds = 0 } = row;
  return {
    ...Object.fromEntries([...amounts, "netSales"].map(field => [field, rupees(row[field] ?? 0)])),
    excluded: rupees(collected - refunds - net), orders, units,
    aov: orders ? rupees(Math.round(net / orders)) : 0,
  };
}

const customerLookup = {
  $lookup: { from: User.collection.name, localField: "user", foreignField: "_id",
    pipeline: [{ $project: { name: 1, email: 1 } }], as: "customer" },
};

function facets(view, range) {
  const current = range ? [{ $match: { date: { $gte: range.from } } }] : [];
  const sales = [...current, { $match: { paid: true, net: { $gt: 0 } } }];
  const groupSales = _id => ({ $group: { _id, revenue: { $sum: "$net" }, orders: { $sum: 1 } } });
  const buyers = [...sales, groupSales("$user")];
  const common = {
    totals: [{ $match: { paid: true } }, { $group: {
      _id: range ? { $gte: ["$date", range.from] } : true, ...totals,
    } }],
    pending: [...current, { $match: { orderStatus: "payment_pending", paymentStatus: "pending" } },
      { $count: "count" }],
    statuses: [...current, { $match: Order.placedFilter() },
      { $group: { _id: "$orderStatus", count: { $sum: 1 } } }],
    issues: [...current, { $match: { issue: { $ne: null } } }, { $group: {
      _id: "$issue", count: { $sum: 1 }, example: { $first: "$_id" },
    } }],
  };
  if (view === "dashboard") return {
    ...common,
    recent: [{ $match: Order.placedFilter() }, { $sort: { createdAt: -1, _id: -1 } },
      { $limit: 5 }, customerLookup, { $project: {
        itemCount: 1, createdAt: 1, orderStatus: 1, amount: "$collected", name: { $first: "$customer.name" },
      } }],
  };
  return {
    ...common,
    days: [...sales, groupSales({ $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: ZONE } }), { $sort: { _id: 1 } }],
    mix: [...sales, groupSales("$paymentMethod")],
    top: [...buyers, { $sort: { revenue: -1, _id: 1 } }, { $limit: 5 }, { $set: { user: "$_id" } },
      customerLookup, { $project: { revenue: 1, orders: 1, name: { $first: "$customer.name" }, email: { $first: "$customer.email" } } }],
    buyers: [...buyers, { $group: { _id: null, total: { $sum: 1 }, repeat: countIf({ $gt: ["$orders", 1] }) } }],
  };
}

// Fill calendar gaps from grouped days, never individual orders. UTC here
// represents calendar labels already converted to IST by MongoDB.
function charts(days, range) {
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => ({ d, revenue: 0, orders: 0 }));
  const start = Date.parse(range?.start ?? days[0]?._id);
  const end = Date.parse(range?.end ?? days.at(-1)?._id);
  const span = (end - start) / DAY + 1;
  const unit = !days.length && !range || span <= 31 ? "day" : span <= 120 ? "week" : "month";
  const buckets = new Map();
  const weekday = ms => (new Date(ms).getUTCDay() + 6) % 7;
  const bucketKey = ms => unit === "month" ? key(ms).slice(0, 7) : key(unit === "week" ? ms - weekday(ms) * DAY : ms);
  for (let t = start; t <= end;) {
    const date = new Date(t);
    buckets.set(bucketKey(t), { key: bucketKey(t), revenue: 0, orders: 0 });
    t = unit === "month" ? date.setUTCMonth(date.getUTCMonth() + 1, 1) : t + DAY;
  }
  for (const day of days) {
    const t = Date.parse(day._id);
    for (const entry of [weekdays[weekday(t)], buckets.get(bucketKey(t))]) {
      entry.revenue += day.revenue;
      entry.orders += day.orders;
    }
  }
  const convert = row => ({ ...row, revenue: rupees(row.revenue) });
  return { weekdays: weekdays.map(convert), trend: { unit, buckets: [...buckets.values()].map(convert) } };
}

async function inventory() {
  const [accounts, products] = await Promise.all([
    User.aggregate([{ $group: { _id: null, total: { $sum: 1 }, verified: countIf("$verified"), banned: countIf("$banned") } }]),
    Product.aggregate([{ $facet: {
      totals: [{ $group: { _id: null, total: { $sum: 1 }, visible: countIf("$visible"),
        low: countIf({ $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", LOW_STOCK] }] }),
        out: countIf({ $lte: ["$stock", 0] }) } }],
      alerts: [{ $match: { stock: { $lte: LOW_STOCK } } }, { $sort: { stock: 1, _id: 1 } }, { $limit: 5 },
        { $lookup: { from: Category.collection.name, localField: "category", foreignField: "_id", as: "category" } },
        { $project: { name: 1, stock: 1, price: 1, images: { $slice: ["$images", 1] }, category: { $first: "$category.name" } } }],
    } }]),
  ]);
  return { accounts: accounts[0] ?? { total: 0, verified: 0, banned: 0 },
    products: products[0].totals[0] ?? { total: 0, visible: 0, low: 0, out: 0 },
    alerts: products[0].alerts, lowStockThreshold: LOW_STOCK };
}

// Requests have their own lifecycle. An order can have a rejected request
// followed by a new one, and either can fall outside the order date range.
async function returnRequestCounts(range) {
  const [counts] = await Return.aggregate([
    ...(range ? [{ $match: { createdAt: { $gte: range.from, $lt: range.until } } }] : []),
    { $group: { _id: null, total: { $sum: 1 },
      completed: countIf({ $in: ["$status", ["received", "refunded"]] }) } },
  ]);
  return { total: counts?.total ?? 0, completed: counts?.completed ?? 0 };
}

class ReportingService {
  static async report({ view, start, end }) {
    const range = period(start, end);
    if (view === "dashboard" && range) throw new ValidationError("Dashboard uses all-time totals");
    try {
      const pipeline = [
        ...(range ? [{ $match: { $or: [
          { orderDate: { $gte: range.previous, $lt: range.until } },
          { orderDate: null, createdAt: { $gte: range.previous, $lt: range.until } },
        ] } }] : []),
        { $set: { date: { $ifNull: ["$orderDate", "$createdAt"] } } },
        ...financialStages(), { $facet: facets(view, range) },
      ];
      const [[data], stock, returnRequests] = await Promise.all([
        Order.aggregate(pipeline), view === "dashboard" ? inventory() : null, returnRequestCounts(range),
      ]);
      const statuses = Object.fromEntries(data.statuses.map(row => [row._id, row.count]));
      const common = {
        returnRequests, pendingPayments: data.pending[0]?.count ?? 0,
        cur: summary(data.totals.find(row => row._id)),
        prev: range ? summary(data.totals.find(row => !row._id)) : null,
        statuses, totalOrders: data.statuses.reduce((sum, row) => sum + row.count, 0),
        issues: data.issues.map(row => ({ reason: row._id, count: row.count, example: row.example })),
      };
      if (stock) return { ...common, ...stock, recent: data.recent.map(row => ({ ...row, amount: rupees(row.amount) })) };
      const { total = 0, repeat = 0 } = data.buyers[0] ?? {};
      const methods = { cod: "Cash on delivery", wallet: "Wallet", razorpay: "Razorpay" };
      return {
        ...common, ...charts(data.days, range),
        paymentMix: data.mix.map(row => ({ name: methods[row._id], revenue: rupees(row.revenue), orders: row.orders })),
        topCustomers: data.top.map(row => ({ ...row, name: row.name ?? "Customer", revenue: rupees(row.revenue) })),
        repeatCustomers: { total, repeat, pct: total ? repeat * 100 / total : 0 },
      };
    } catch (error) {
      logger.error("Failed to load admin report", { view, error: error.message });
      throw error;
    }
  }
}

module.exports = ReportingService;
