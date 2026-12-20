const mongoose = require("mongoose");
const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { mongoFixture } = require("../setup/mongo");
const Order = require("../../models/Order");
const Product = require("../../models/Product");
const Wallet = require("../../models/Wallet");
const Admin = require("../../models/Admin");
const StockReservation = require("../../models/StockReservation");
const OrderService = require("../../services/Orderservice");
const ReturnService = require("../../services/Returnservice");
const { generateAdminToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const { inconsistentCodOrders } = require("../../scripts/auditCodOrders");

mongoFixture({ replicaSet: true });
const app = express();
app.use(cookieParser(), express.json());
app.use("/api/admin", require("../../routes/admin/Orders"), require("../../routes/admin/Return"));
app.use(errorHandler);
const id = () => new mongoose.Types.ObjectId();
const move = (order, status) => OrderService.updateOrderStatus(order._id, status);

async function fixture(orderStatus, paymentMethod = "cod", paymentStatus = paymentMethod === "cod" ? "cod" : "paid") {
  const product = await Product.create({ name: "Fixture", description: "Order fixture", brand: "Test",
    price: 100, stock: 5, category: id(), subCategory: id() });
  return Order.create({
    user: id(), address: id(), subtotal: 200, totalAmount: 200, orderStatus, paymentMethod, paymentStatus,
    items: [{ product: product._id, quantity: 2, price: 100, finalAmount: 200 }],
  });
}

test.each([
  ["payment_pending", "confirmed"], ["payment_pending", "shipped"], ["confirmed", "delivered"],
  ["confirmed", "confirmed"], ["confirmed", "out_for_delivery"], ["shipped", "cancelled"],
  ["shipped", "confirmed"], ["shipped", "delivered"], ["out_for_delivery", "shipped"],
  ["delivered", "confirmed"], ["delivered", "return_requested"], ["cancelled", "shipped"],
  ["return_requested", "returned"], ["return_requested", "delivered"], ["returned", "confirmed"],
])("rejects %s to %s without modifying the order", async (from, to) => {
  const order = await fixture(from);
  const before = await Order.findById(order.id).lean();
  await expect(move(order, to)).rejects.toMatchObject({ statusCode: 409 });
  expect(await Order.findById(order.id).lean()).toEqual(before);
});

test.each(["pending", "failed", "refunded"])("does not fulfill an inconsistent %s payment", async status => {
  const order = await fixture("out_for_delivery", "cod", status);
  await expect(move(order, "delivered")).rejects.toMatchObject({ statusCode: 409 });
  expect((await Order.findById(order.id)).paymentStatus).toBe(status);
});

test("the guarded HTTP endpoint validates requests, advances fulfillment and reports fresh allowed actions", async () => {
  const order = await fixture("confirmed");
  const admin = await Admin.create({ name: "Test Admin", email: "admin@example.com", password: "TestOnly123!" });
  const cookie = `adminToken=${generateAdminToken({ id: admin.id })}`;
  const patch = status => request(app).patch(`/api/admin/orders/${order.id}/status`).set("Cookie", cookie).send({ status });
  const read = async () => {
    const list = await request(app).get("/api/admin/orders").query({ search: order.id }).set("Cookie", cookie).expect(200);
    return list.body.data.orders[0];
  };
  expect((await read()).allowedNextStatuses).toEqual(["shipped", "cancelled"]);
  await patch("unknown").expect(400);
  await patch("delivered").expect(409);
  await patch("shipped").expect(200);
  expect(await read()).toMatchObject({ allowedNextStatuses: ["out_for_delivery"], paymentStatus: "cod" });
  await patch("out_for_delivery").expect(200);
  expect(await read()).toMatchObject({ allowedNextStatuses: ["delivered"], paymentStatus: "cod" });
  await patch("delivered").expect(200);
  expect(await Order.collection.findOne({ _id: order._id })).toMatchObject({
    orderStatus: "delivered", paymentMethod: "cod", paymentStatus: "paid",
  });
  expect(await read()).toMatchObject({ orderStatus: "delivered", paymentMethod: "cod", paymentStatus: "paid",
    allowedNextStatuses: [], trackingDates: { shipped: expect.any(String), outForDelivery: expect.any(String), delivered: expect.any(String) } });
  const history = await OrderService.getOrders(String(order.user));
  expect(history.orders[0]).toMatchObject({ orderStatus: "delivered", paymentMethod: "cod", paymentStatus: "paid" });
});

test("concurrent COD collection commits once, with no second timestamp or wallet entry", async () => {
  const order = await fixture("out_for_delivery");
  const results = await Promise.allSettled([move(order, "delivered"), move(order, "delivered")]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find(r => r.status === "rejected").reason.statusCode).toBe(409);
  const saved = await Order.findById(order.id).lean();
  expect(saved).toMatchObject({ orderStatus: "delivered", paymentStatus: "paid", paymentMethod: "cod" });
  await expect(move(order, "delivered")).rejects.toMatchObject({ statusCode: 409 });
  expect(await Order.findById(order.id).lean()).toEqual(saved);
  expect(await Wallet.exists({ user: order.user })).toBeNull();
});

test.each([["wallet", "paid"], ["wallet", "partially_refunded"], ["razorpay", "paid"],
  ["razorpay", "partially_refunded"]])("delivery retains %s payment state %s", async (method, status) => {
  const order = await fixture("out_for_delivery", method, status);
  await move(order, "delivered");
  expect(await Order.findById(order.id)).toMatchObject({ orderStatus: "delivered", paymentStatus: status, paymentMethod: method });
  expect(await Wallet.exists({ user: order.user })).toBeNull();
});

test.each(["cod", "wallet", "razorpay"])("concurrent admin cancellation of %s restores stock once and only refunds prepaid orders", async method => {
  const order = await fixture("confirmed", method);
  const results = await Promise.allSettled([move(order, "cancelled"), move(order, "cancelled")]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(await Order.findById(order.id)).toMatchObject({ orderStatus: "cancelled", cancelledBy: "admin",
    paymentStatus: method === "cod" ? "cod" : "refunded" });
  await expect(move(order, "delivered")).rejects.toMatchObject({ statusCode: 409 });
  expect((await Product.findById(order.items[0].product)).stock).toBe(7);
  const wallet = await Wallet.findOne({ user: order.user });
  if (method === "cod") expect(wallet).toBeNull();
  else expect(wallet).toMatchObject({ balance: 200, transactions: [{ amount: 200, reason: "refund" }] });
});

test("dispatch and customer cancellation cannot both win", async () => {
  const order = await fixture("confirmed", "wallet");
  await StockReservation.create({ orderId: order.id, user: order.user, items: order.items, totalAmount: 200,
    status: "confirmed", expiresAt: new Date(Date.now() + 60000) });
  const results = await Promise.allSettled([move(order, "shipped"),
    OrderService.cancelOrder(order.user, { orderId: order.id, cancelReason: "Changed mind" })]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  const cancelled = (await Order.findById(order.id)).orderStatus === "cancelled";
  expect((await Product.findById(order.items[0].product)).stock).toBe(cancelled ? 7 : 5);
  expect((await Wallet.findOne({ user: order.user }))?.balance ?? 0).toBe(cancelled ? 200 : 0);
});

test("a COD return requires delivery and only the return service can reject it", async () => {
  const order = await fixture("out_for_delivery");
  const start = () => ReturnService.generateReturn(order.user, { orderId: order.id, reasonForreturning: "other" });
  await expect(start()).rejects.toThrow(/Only delivered/);
  await move(order, "delivered");
  const ret = await start();
  await expect(move(order, "shipped")).rejects.toMatchObject({ statusCode: 409 });
  await ReturnService.updateReturnStatus(ret._id, "rejected", { rejectionReason: "Test rejection" });
  expect(await Order.findById(order.id)).toMatchObject({ orderStatus: "delivered", paymentStatus: "paid" });
});

test("historical COD audit reports mismatches without changing them", async () => {
  const delivered = await fixture("delivered");
  const cancelled = await fixture("cancelled", "cod", "paid");
  const valid = await fixture("delivered", "cod", "paid");
  const before = await Order.findById(delivered.id).lean();
  const ids = (await inconsistentCodOrders()).map(o => String(o._id));
  expect(ids).toEqual(expect.arrayContaining([delivered.id, cancelled.id]));
  expect(ids).not.toContain(valid.id);
  expect(await Order.findById(delivered.id).lean()).toEqual(before);
});

test("a stock restoration failure rolls back the admin cancellation and refund", async () => {
  const order = await fixture("confirmed", "wallet");
  await Product.deleteOne({ _id: order.items[0].product });
  await expect(move(order, "cancelled")).rejects.toMatchObject({ statusCode: 409 });
  expect(await Order.findById(order.id)).toMatchObject({ orderStatus: "confirmed", paymentStatus: "paid" });
  expect(await Wallet.exists({ user: order.user })).toBeNull();
});

test("approved COD return restores stock and refunds exactly once on receipt", async () => {
  const order = await fixture("out_for_delivery");
  await move(order, "delivered");
  const { Coupon, CouponRedemption } = require("../../models/Coupon");
  const coupon = await Coupon.create({ code: "NEWYEARSMASH", discountType: "fixed", discountValue: 10,
    usageLimit: 1, startDate: new Date(0), expiryDate: new Date(Date.now() + 60000) });
  order.coupon = coupon._id;
  await Order.updateOne({ _id: order.id }, { coupon: coupon._id });
  await require("../../services/Paymentservice").createCouponRedemption(order);
  const ret = await ReturnService.generateReturn(order.user, { orderId: order.id, reasonForreturning: "other" });
  const update = status => ReturnService.updateReturnStatus(ret._id, status);
  await expect(update("received")).rejects.toMatchObject({ statusCode: 409 });
  const admin = await Admin.create({ name: "Admin", email: "pickup@example.com", password: "TestOnly123!" });
  const cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  for (const status of ["approved", "pickup_scheduled", "picked_up"]) {
    const response = await request(app).post("/api/admin/return/" + ret._id + "/status")
      .set("Cookie", cookie).send({ status }).expect(200);
    expect(response.body.data.status).toBe(status);
    expect((await ReturnService.getReturns(order.user))[0].status).toBe(status);
  }
  expect((await update("received")).status).toBe("refunded");
  await expect(update("received")).rejects.toMatchObject({ statusCode: 409 });
  expect((await Order.findById(order.id)).orderStatus).toBe("returned");
  expect((await Product.findById(order.items[0].product)).stock).toBe(7);
  expect((await Wallet.findOne({ user: order.user })).balance).toBe(200);
  expect((await Coupon.findById(coupon.id)).usedCount).toBe(0);
  expect(await CouponRedemption.exists({ order: order.id })).toBeNull();
});

test("admin returns preserve stored order references when population cannot find the order", async () => {
  const Return = require("../../models/Return");
  const order = await fixture("delivered", "cod", "paid");
  const missing = id();
  const base = { user: order.user, reason: "other", status: "rejected" };
  await Return.collection.insertMany([{ ...base, order: order._id }, { ...base, order: missing }, { ...base }]);
  const admin = await Admin.create({ name: "Test Admin", email: "references@example.com", password: "TestOnly123!" });
  const api = express();
  api.use(cookieParser(), require("../../routes/admin/Return"), errorHandler);
  const { body } = await request(api).get("/returns").set("Cookie", "adminToken=" + generateAdminToken({ id: admin.id })).expect(200);
  expect(body.data.map(row => row.order?._id ?? row.order ?? null)).toEqual(expect.arrayContaining([order.id, String(missing), null]));
});

test("historical COD collection needs explicit admin confirmation and can only win once", async () => {
  const admin = await Admin.create({ name: "Collections", email: "collections@example.com", password: "TestOnly123!" });
  const cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  const confirm = (order, collected = true) => request(app)
    .patch("/api/admin/orders/" + order.id + "/cod-collection").set("Cookie", cookie).send({ collected });
  const historical = await fixture("delivered");
  for (const value of [false, "true", null]) await confirm(historical, value).expect(400);
  for (const order of [await fixture("cancelled"), await fixture("out_for_delivery"),
    await fixture("returned"), await fixture("delivered", "wallet"), await fixture("delivered", "razorpay")]) {
    await confirm(order).expect(409);
  }
  const attempts = await Promise.all([confirm(historical), confirm(historical)]);
  expect(attempts.map(response => response.status).sort()).toEqual([200, 409]);
  const saved = await Order.findById(historical.id).select("+codCollectionConfirmedBy +codCollectionConfirmedAt");
  expect(saved).toMatchObject({ paymentStatus: "paid", paymentMethod: "cod", orderStatus: "delivered",
    codCollectionConfirmedBy: admin._id, codCollectionConfirmedAt: expect.any(Date) });
  expect(await inconsistentCodOrders()).not.toContainEqual(expect.objectContaining({ _id: historical._id }));
});
