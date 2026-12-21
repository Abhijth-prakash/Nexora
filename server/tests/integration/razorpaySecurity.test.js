const crypto = require("node:crypto");
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const Order = require("../../models/Order");
const Product = require("../../models/Product");
const Stock = require("../../models/StockReservation");
const Wallet = require("../../models/Wallet");
const { SourceRefund, Receipt } = require("../../models/Razorpay");
const Payment = require("../../services/Paymentservice");
const Orders = require("../../services/Orderservice");
const { reconcile } = require("../../services/RazorpayReconciliation");
const provider = require("../../config/razorpay");
const { RazorPay } = require("../../config/config");
const { mongoFixture } = require("../setup/mongo");
require("../../models/Return");

mongoFixture({ replicaSet: true });
const app = express().use(require("../../routes/razorpayWebhook")).use(express.json());
const id = () => new mongoose.Types.ObjectId();
const sign = (body, key = RazorPay.webhookSecret) => crypto.createHmac("sha256", key).update(body).digest("hex");
const body = (entity, name = "payment.captured") => JSON.stringify({
  event: name, payload: { [name.split(".")[0]]: { entity } },
}, null, 2);
function send(raw, eventId = String(id()), signature = sign(raw)) {
  const post = request(app).post("/api/webhooks/razorpay").type("json").set("x-razorpay-event-id", eventId);
  if (signature) post.set("x-razorpay-signature", signature);
  return post.send(raw);
}
async function checkout() {
  const product = await Product.create({ name: "Fixture product", price: 100, size: ["M"], brand: "Fixture",
    category: id(), subCategory: id(), description: "Fixture product", stock: 0 });
  const user = id();
  const items = [{ product: product.id, quantity: 1, price: 100, finalAmount: 100 }];
  const order = await Order.create({ user, items, isBuyNow: true, address: id(), paymentMethod: "razorpay",
    subtotal: 100, totalAmount: 100, razorpayOrderId: "order_" + id(), reconcileAt: new Date(0) });
  const reservation = await Stock.create({ user, items, orderId: order.id, totalAmount: 100,
    expiresAt: new Date(Date.now() + 60000) });
  const payment = { id: "pay_" + id(), order_id: order.razorpayOrderId, status: "captured",
    captured: true, amount: 10000, currency: "INR" };
  const fetch = jest.spyOn(provider.payments, "fetch").mockResolvedValue(payment);
  const list = jest.spyOn(provider.orders, "fetchPayments").mockResolvedValue({ items: [payment] });
  const browser = () => Payment.verifyPayment(user, {
    razorpay_order_id: payment.order_id, razorpay_payment_id: payment.id,
    razorpay_signature: sign(payment.order_id + "|" + payment.id, RazorPay.api_secret),
  });
  return { payment, order, reservation, product, fetch, list, browser, read: () => Order.findById(order.id) };
}

beforeEach(async () => {
  await Order.updateMany({}, { $set: { reconcileAt: null } });
  await SourceRefund.updateMany({}, { $set: { nextCheck: null } });
});

test("missing, wrong and reserialized signatures never reach Razorpay", async () => {
  const { fetch, payment } = await checkout();
  const raw = body(payment);
  for (const signature of [null, "invalid", sign(JSON.stringify(JSON.parse(raw)))])
    await send(raw, String(id()), signature).expect(401);
  expect(fetch).not.toHaveBeenCalled();
});

test.each(["browser", "webhook", "concurrent"])("capture once with %s first and duplicate deliveries", async first => {
  const { payment, browser, order, read } = await checkout();
  const eventId = String(id());
  const deliver = () => send(body(payment), eventId).expect(200);
  if (first === "browser") await browser();
  if (first === "webhook") await deliver();
  await Promise.all([deliver(), deliver(), browser()]);
  expect(await read()).toMatchObject({ orderStatus: "confirmed", paymentStatus: "paid", razorpay_payment_id: payment.id });
  expect(await Receipt.countDocuments({ _id: eventId })).toBe(1);
  expect(await Stock.exists({ orderId: order.id })).toBeNull();
  expect(await SourceRefund.exists({ order: order.id })).toBeNull();
});

test("provider outage leaves event retryable and unrelated IDs cannot confirm", async () => {
  const { payment, fetch, read } = await checkout();
  const eventId = String(id());
  fetch.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ ...payment, id: "pay_unrelated" })
    .mockResolvedValueOnce({ ...payment, order_id: "order_unrelated" });
  await send(body(payment), eventId).expect(503);
  await send(body(payment), eventId).expect(400);
  await send(body(payment), eventId).expect(400);
  expect(await Receipt.exists({ _id: eventId })).toBeNull();
  expect((await read()).paymentStatus).toBe("pending");
  await send(body(payment), eventId).expect(200);
});

test.each([{ amount: 999 }, { currency: "USD" }])("mismatched capture never fulfills %j", async changes => {
  const { payment, fetch, read } = await checkout();
  fetch.mockResolvedValue({ ...payment, ...changes });
  await send(body(payment)).expect(200);
  expect((await read()).paymentStatus).toBe("pending");
  expect(await SourceRefund.findById(payment.id)).toMatchObject({ reason: "amount_or_currency", ...changes });
});

test("failed event, retry, stale event, successful capture then out-of-order failure", async () => {
  const { payment, order, fetch, list, read } = await checkout();
  const failure = { ...payment, status: "failed", captured: false };
  fetch.mockResolvedValue(failure);
  list.mockResolvedValue({ items: [failure] });
  await send(body(failure, "payment.failed")).expect(200);
  expect((await read()).paymentStatus).toBe("failed");
  await Order.updateOne({ _id: order.id }, { deliveryAddress: { phone: "+919876543210", country: "India" } });
  await Payment.razorpayService(order.id, order.user);
  await send(body(failure, "payment.failed")).expect(200);
  expect((await read()).paymentStatus).toBe("pending");
  const success = { ...payment, id: "pay_" + id() };
  fetch.mockResolvedValueOnce(success);
  await send(body(success)).expect(200);
  await send(body(failure, "payment.failed")).expect(200);
  expect((await read()).paymentStatus).toBe("paid");
});

test("expiration racing a capture restores the last unit exactly once", async () => {
  const { reservation, payment, read, product } = await checkout();
  await Stock.updateOne({ _id: reservation.id }, { expiresAt: new Date(0) });
  await Promise.all([Orders.expireReservation(reservation.id), Orders.expireReservation(reservation.id),
    send(body(payment)).expect(200)]);
  expect((await read()).orderStatus).toBe("cancelled");
  expect((await Product.findById(product.id)).stock).toBe(1);
  expect(await SourceRefund.findById(payment.id)).toMatchObject({ status: "queued" });
});

test("a second distinct capture produces only one source refund with no wallet credit", async () => {
  const { order, payment, fetch, read } = await checkout();
  await send(body(payment)).expect(200);
  const extra = { ...payment, id: "pay_" + id() };
  fetch.mockResolvedValue(extra);
  await Promise.all([send(body(extra)).expect(200), send(body(extra)).expect(200)]);
  expect((await read()).razorpay_payment_id).toBe(payment.id);
  expect(await SourceRefund.countDocuments({ order: order.id })).toBe(1);
  expect(await Wallet.exists({ user: order.user })).toBeNull();
});

test("cancelled capture, ambiguous refund retry, provider failure and verified processing", async () => {
  const { order, payment, read } = await checkout();
  await Order.updateOne({ _id: order.id }, { orderStatus: "cancelled" });
  await send(body(payment)).expect(200);
  const intent = () => SourceRefund.findById(payment.id);
  const refund = { id: "rfnd_" + id(), payment_id: payment.id, status: "pending", amount: 10000, currency: "INR" };
  jest.spyOn(provider.payments, "fetchMultipleRefund").mockResolvedValue({ items: [] });
  const post = jest.spyOn(provider.api.rq, "post").mockRejectedValueOnce(new Error()).mockResolvedValue({ data: refund });
  const retry = async () => {
    await SourceRefund.updateOne({ _id: payment.id }, { nextCheck: new Date(0) });
    await Promise.all([reconcile(), reconcile()]);
  };
  await retry();
  expect((await intent()).status).toBe("queued");
  await retry();
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
  expect(await intent()).toMatchObject({ status: "pending", refundId: refund.id });
  const fetch = jest.spyOn(provider.payments, "fetchRefund").mockResolvedValue({ ...refund, status: "failed" });
  await send(body(refund, "refund.failed")).expect(200);
  expect((await intent()).status).toBe("failed");
  const next = { ...refund, id: "rfnd_" + id() };
  post.mockResolvedValue({ data: next });
  await retry();
  expect(post.mock.calls[2][1].receipt).not.toBe(post.mock.calls[0][1].receipt);
  fetch.mockResolvedValue({ ...next, status: "processed" });
  await send(body(next, "refund.processed")).expect(200);
  await send(body(refund, "refund.failed")).expect(200);
  await reconcile();
  expect(post).toHaveBeenCalledTimes(3);
  expect(await intent()).toMatchObject({ status: "processed", refundId: next.id });
  expect((await read()).orderStatus).toBe("cancelled");
});

test("browser closure with a missed webhook recovers after temporary provider failure", async () => {
  const { order, list, read } = await checkout();
  list.mockRejectedValueOnce(new Error());
  await reconcile();
  expect((await read()).paymentStatus).toBe("pending");
  await Order.updateOne({ _id: order.id }, { reconcileAt: new Date(0) });
  await Promise.all([reconcile(), reconcile()]);
  expect(list).toHaveBeenCalledTimes(2);
  expect((await read()).paymentStatus).toBe("paid");
});

test.each(["cod", "refunded", "partially_refunded"])("%s cannot be reopened by failure or wallet", async status => {
  const { order, read } = await checkout();
  await Order.updateOne({ _id: order.id }, { orderStatus: "confirmed", paymentStatus: status,
    paymentMethod: status === "cod" ? "cod" : "razorpay" });
  await expect(Payment.recordPaymentFailure(order.user, { orderId: order.id })).rejects.toThrow();
  await expect(Payment.PayByWallet(order.user, { orderId: order.id })).rejects.toThrow();
  expect((await read()).paymentStatus).toBe(status);
});

test("a lost refund response recovers by receipt without a second POST", async () => {
  const { payment, order } = await checkout();
  await Order.updateOne({ _id: order.id }, { orderStatus: "cancelled" });
  await send(body(payment)).expect(200);
  const post = jest.spyOn(provider.api.rq, "post").mockRejectedValue(new Error());
  await reconcile();
  const receipt = post.mock.calls[0][1].receipt;
  jest.spyOn(provider.payments, "fetchMultipleRefund").mockResolvedValue({ items: [{
    receipt, id: "rfnd_" + id(), payment_id: payment.id, amount: payment.amount,
    currency: payment.currency, status: "processed",
  }] });
  await SourceRefund.updateOne({ _id: payment.id }, { nextCheck: new Date(0) });
  await reconcile();
  expect(post).toHaveBeenCalledTimes(1);
  expect((await SourceRefund.findById(payment.id)).status).toBe("processed");
});

test("legacy refunded Razorpay order without a winning ID requires review instead of double credit", async () => {
  const { order, payment } = await checkout();
  await Order.updateOne({ _id: order.id }, { orderStatus: "cancelled", paymentStatus: "refunded" });
  await send(body(payment)).expect(200);
  const post = jest.spyOn(provider.api.rq, "post");
  await reconcile();
  expect(post).not.toHaveBeenCalled();
  expect((await SourceRefund.findById(payment.id)).status).toBe("review");
});
