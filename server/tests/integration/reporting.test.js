const express = require("express");
const request = require("supertest");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
const { mongoFixture } = require("../setup/mongo");
const { generateAdminToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const ReportingService = require("../../services/ReportingService");
const User = require("../../models/User");
const Order = require("../../models/Order");
const Wallet = require("../../models/Wallet");
const Product = require("../../models/Product");
const Admin = require("../../models/Admin");
const Return = require("../../models/Return");

mongoFixture();
const app = express();
app.use(cookieParser());
app.use("/admin", require("../../routes/admin/Orders"));
app.use(errorHandler);
const id = () => new mongoose.Types.ObjectId();
const customer = id();
const date = new Date("2025-03-01T00:00:00+05:30");
const sale = (overrides = {}) => ({
  user: customer, address: id(), orderDate: date, orderStatus: "confirmed",
  paymentMethod: "razorpay", paymentStatus: "paid", subtotal: 100, totalAmount: 100,
  items: [{ product: id(), quantity: 2, price: 50, finalAmount: 100 }], ...overrides,
});
const dashboard = () => ReportingService.report({ view: "dashboard" });
const sales = (query = {}) => ReportingService.report({ view: "sales", ...query });
beforeEach(async () => {
  await Promise.all([Order, Product, Wallet, User, Return].map(model => model.deleteMany({})));
});

test("empty dashboard and sales report", async () => {
  const report = await dashboard();
  expect(report).toMatchObject({ accounts: { total: 0 }, products: { total: 0 }, totalOrders: 0, cur: { net: 0 } });
  expect(await sales()).toMatchObject({ cur: report.cur, trend: { buckets: [] }, topCustomers: [] });
});

test("global counts, stock and totals exceed page sizes and follow updates", async () => {
  await User.insertMany(Array.from({ length: 12 }, (_, i) => ({
    name: "Test User", email: `u${i}@example.com`, verified: i < 9, banned: i >= 10,
  })));
  await Product.insertMany(Array.from({ length: 14 }, (_, i) => ({
    name: "Product " + i, brand: "Fixture", description: "Test", category: id(), subCategory: id(),
    stock: 13 - i, price: 50, visible: i !== 0,
  })));
  await Order.insertMany(Array.from({ length: 11 }, () => sale()));
  await Order.create(sale({ orderStatus: "payment_pending", paymentStatus: "pending" }));
  const first = await dashboard();
  expect(first).toMatchObject({ totalOrders: 11, statuses: { confirmed: 11 }, cur: { net: 1100, units: 22 },
    accounts: { total: 12, verified: 9, banned: 2 }, products: { total: 14, visible: 13, low: 10, out: 1 } });
  expect(first.recent).toHaveLength(5);
  expect(first.alerts.map(p => p.stock)).toEqual([0, 1, 2, 3, 4]);
  await Order.updateOne({ orderStatus: "confirmed" }, { orderStatus: "shipped" });
  await Order.create(sale());
  expect(await dashboard()).toMatchObject({ totalOrders: 12, statuses: { confirmed: 11, shipped: 1 }, cur: { net: 1200 } });
});

test("both views reconcile paid orders, unpaid COD, refunds, quantities, delivery and discounts once", async () => {
  const [online, wallet, cod, partial, cancelled, returned] = await Order.insertMany([
    sale({ subtotal: 120, discountAmount: 25, totalAmount: 100 }),
    sale({ paymentMethod: "wallet" }),
    sale({ paymentMethod: "cod", orderStatus: "delivered" }),
    sale({ paymentStatus: "partially_refunded", refundedAmount: 25.25 }),
    sale({ orderStatus: "cancelled", paymentStatus: "refunded", refundedAmount: 100 }),
    sale({ orderStatus: "returned", return: id() }),
    sale({ paymentMethod: "cod", paymentStatus: "cod" }),
    sale({ paymentMethod: "cod", paymentStatus: "cod", orderStatus: "delivered" }),
    sale({ paymentMethod: "cod", orderStatus: "shipped" }),
    sale({ paymentStatus: "failed", orderStatus: "payment_pending" }),
    sale({ paymentStatus: "pending", orderStatus: "payment_pending" }),
  ]);
  await Return.create({ _id: returned.return, order: returned.id, user: customer, reason: "other",
    status: "refunded", refund: { amount: 100, status: "completed" } });
  await Wallet.collection.insertOne({ user: customer, balance: 999, transactions: [
    { order: wallet._id, type: "debit", reason: "order_payment", amount: 100 },
    { order: online._id, type: "debit", reason: "order_payment", amount: 10 },
    { type: "credit", reason: "top_up", amount: 999 },
    { order: partial._id, item: partial.items[0]._id, type: "credit", reason: "refund", amount: 25.25 },
    { order: cancelled._id, type: "credit", reason: "refund", amount: 100 },
    { order: returned._id, type: "credit", reason: "order_return_refund", amount: 100 },
  ] });
  const report = await sales();
  // Six collected orders at 100 each, minus two full refunds and 25.25.
  expect(report.cur).toEqual({ gross: 620, discounts: 25, delivery: 5, collected: 600, refunds: 225.25,
    net: 374.75, netSales: 369.75, orders: 4, units: 8, aov: 93.69, excluded: 0 });
  expect((await dashboard()).cur).toEqual(report.cur);
  expect(report.trend.buckets[0].revenue).toBe(374.75);
  expect(report.weekdays[5].revenue).toBe(374.75);
  expect(report.paymentMix).toEqual(expect.arrayContaining([
    { name: "Razorpay", revenue: 174.75, orders: 2 }, { name: "Wallet", revenue: 100, orders: 1 },
    { name: "Cash on delivery", revenue: 100, orders: 1 },
  ]));
  expect(report.topCustomers[0].revenue).toBe(374.75);
  expect(report.repeatCustomers).toEqual({ total: 1, repeat: 1, pct: 100 });
  expect(report.issues).toHaveLength(2);
  expect((await Order.findById(cod.id)).paymentStatus).toBe("paid");
});

test("wallet-only credits are deduplicated and terminal discrepancies are reported without edits", async () => {
  const order = await Order.create(sale());
  const credit = { order: order._id, item: order.items[0]._id, type: "credit", reason: "refund", amount: 20 };
  await Wallet.create({ user: customer, transactions: [credit, credit] });
  await Order.create(sale({ orderStatus: "returned" }));
  const report = await sales();
  expect(report.cur).toMatchObject({ net: 80, excluded: 100, refunds: 20 });
  expect(report.issues).toHaveLength(2);
  expect((await Order.findById(order.id)).refundedAmount).toBe(0);
});

test("IST inclusive dates, previous period, leap day, legacy date fallback and precision", async () => {
  const prices = [5, 0.1, 0.2, 9];
  await Order.insertMany([-1, 0, 86399999, 86400000].map((ms, i) =>
    sale({ orderDate: new Date(+date + ms), totalAmount: prices[i], subtotal: prices[i] })));
  await Order.collection.insertOne({ ...sale(), orderDate: null, createdAt: date });
  const report = await sales({ start: "2025-03-01", end: "2025-03-01" });
  expect(report.cur.net).toBe(100.3);
  expect(report.prev.net).toBe(5);
  expect(report.trend.buckets).toEqual([{ key: "2025-03-01", revenue: 100.3, orders: 3 }]);
  expect((await sales({ start: "2024-02-29", end: "2024-02-29" })).cur.orders).toBe(0);
  expect((await sales({ start: "2025-02-24", end: "2025-03-02" })).cur.net).toBe(114.3);
  expect((await sales({ start: "2025-03-01", end: "2025-03-31" })).cur.net).toBe(109.3);
  expect((await sales({ start: "2025-02-01", end: "2025-04-30" })).trend.unit).toBe("week");
  expect((await sales({ start: "2025-01-01", end: "2025-12-31" })).trend.buckets).toHaveLength(12);
});

test("only administrators can request reports and invalid ranges are rejected", async () => {
  const admin = await Admin.create({ name: "Admin", email: "report@example.com", password: "TestOnly123!" });
  const cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  const read = params => request(app).get("/admin/orders/report").set("Cookie", cookie).query({ view: "sales", ...params });
  await request(app).get("/admin/orders/report").expect(401);
  for (const params of [{ start: "2025-01-01" }, { start: "2025-02-29", end: "2025-03-01" },
    { start: "2025-03-01", end: "2025-01-01" }, { start: "", end: "" },
    { start: "2099-01-01", end: "2099-01-01" }, { page: 1 }]) await read(params).expect(400);
  await read({}).expect(200);
});

test("missing partial refund amount stays outside net revenue until reconciled", async () => {
  const order = await Order.create(sale({ paymentStatus: "partially_refunded" }));
  const report = await sales();
  expect(report.cur).toMatchObject({ collected: 100, net: 0, excluded: 100, refunds: 0 });
  expect(report.issues[0].reason).toBe("Missing partial refund amount");
  await Order.updateOne({ _id: order._id }, { "items.0.refund": { status: "completed", amount: 15 } });
  expect((await sales()).cur).toMatchObject({ net: 85, excluded: 0, refunds: 15 });
});

test("today uses the saved sale price even after catalog prices change", async () => {
  const product = await Product.create({ name: "Sale item", brand: "Fixture", description: "Test",
    category: id(), subCategory: id(), price: 50 });
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  await Order.create(sale({ orderDate: now,
    items: [{ product: product._id, quantity: 2, price: 50, finalAmount: 90, discountShare: 10 }],
    discountAmount: 10, totalAmount: 90 }));
  await Product.updateOne({ _id: product._id }, { price: 80 });
  const report = await sales({ start: today, end: today });
  expect(report.cur).toMatchObject({ gross: 100, discounts: 10, net: 90 });
  expect(report.trend.buckets).toEqual([{ key: today, orders: 1, revenue: 90 }]);
});

test("request totals include rejected requests and use request dates independently of order dates", async () => {
  const [first, second] = await Order.insertMany([sale({ orderStatus: "returned" }), sale({ orderStatus: "returned" })]);
  const record = { user: customer, reason: "other", createdAt: date };
  await Return.insertMany([
    { ...record, order: first.id, status: "refunded" },
    { ...record, order: second.id, status: "received" },
    { ...record, order: second.id, status: "rejected", createdAt: new Date(+date - 1) },
  ]);
  for (const report of [await dashboard(), await sales()]) {
    expect(report.returnRequests).toEqual({ total: 3, completed: 2 });
    expect(report.statuses.returned).toBe(2);
  }
  const day = await sales({ start: "2025-03-01", end: "2025-03-01" });
  expect(day.returnRequests).toEqual({ total: 2, completed: 2 });
  const previous = await sales({ start: "2025-02-28", end: "2025-02-28" });
  expect(previous.returnRequests).toEqual({ total: 1, completed: 0 });
  expect(previous.totalOrders).toBe(0);
});

test("pending and failed drafts are distinct from placed orders and return requests", async () => {
  await Order.create([sale(), ...["failed", "pending"].map(paymentStatus =>
    sale({ orderStatus: "payment_pending", paymentStatus }))]);
  for (const report of [await dashboard(), await sales()]) {
    expect(report.totalOrders).toBe(1);
    expect(report.pendingPayments).toBe(1);
    expect(report.statuses).toEqual({ confirmed: 1 });
    expect(report.returnRequests).toEqual({ total: 0, completed: 0 });
    expect(report.cur.net).toBe(100);
  }
});
