const mongoose = require("mongoose");
const Order = require("../../models/Order");
const Product = require("../../models/Product");
const Address = require("../../models/Address");
const Cart = require("../../models/Cart");
const Wallet = require("../../models/Wallet");
const OrderService = require("../../services/Orderservice");
const PaymentService = require("../../services/Paymentservice");
const razorpay = require("../../config/razorpay");
const { AddressValidation } = require("../../utils/validation");
const { mongoFixture } = require("../setup/mongo");
require("../../models/Return");

mongoFixture({ replicaSet: true });
const id = () => new mongoose.Types.ObjectId();
const form = { fullName: "Fixture Customer", address: "42 Market Road", city: "Delhi", state: "Delhi", zipCode: "110001", type: "Home" };

async function productFixture(price = 549) {
  return Product.create({ name: "Fixture Runner", description: "Fixture only", brand: "Test", price,
    stock: 10, size: ["M"], category: id(), subCategory: id(), visible: true });
}

async function placedOrder(status = "paid") {
  const product = await productFixture();
  return Order.create({
    user: id(), address: id(), subtotal: 600, totalAmount: 600, orderStatus: "confirmed",
    paymentStatus: status, paymentMethod: status === "cod" ? "cod" : "razorpay",
    items: [
      { product: product._id, price: 549, finalAmount: 549, quantity: 1 },
      { product: product._id, price: 51, finalAmount: 51, quantity: 1 },
    ],
  });
}

test.each([
  ["98765 43210", "India", "+919876543210"],
  ["+44 (20) 7946-0958", "United Kingdom", "+442079460958"],
  ["1234567890", "India", null],
  ["98765ABCDE", "India", null],
  ["02079460958", "United Kingdom", null],
  ["+1234567890123456", "Canada", null],
])("Joi validates and normalizes %s for %s", (phone, country, expected) => {
  const result = AddressValidation.validate({ ...form, phone, country });
  expect(result.error ? null : result.value.phone).toBe(expected);
});

test.each([false, true])("payment status returns the saved order summary and delivery snapshot (Buy Now %s)", async isBuyNow => {
  const user = id();
  const product = await productFixture();
  const address = await Address.create({ ...form, user, phone: "+919876543210", country: "India" });
  const item = { productId: String(product._id), quantity: 2, size: "M" };
  if (!isBuyNow) await Cart.create({ user, items: [{ product: product._id, quantity: 2, size: "M" }] });
  const generated = await OrderService.GenerateOrder(user, {
    addressId: address._id, isBuyNow, buyNowItem: isBuyNow ? item : undefined,
  });

  await Address.updateOne({ _id: address._id }, { $set: { address: "99 New Address" } });
  await Product.updateOne({ _id: product._id }, { $set: { price: 799, name: "Updated name" } });
  const status = await PaymentService.getPaymentStatus(user, generated.orderId);
  expect(status.reservationValid).toBe(true);
  expect(status.order).toMatchObject({
    subtotal: 1098, discountAmount: 0, totalAmount: 1098, isBuyNow,
    deliveryAddress: { address: "42 Market Road" },
    items: [{ name: "Fixture Runner", size: "M", quantity: 2 }],
  });
  await expect(PaymentService.getPaymentStatus(id(), generated.orderId)).rejects.toThrow("Order not found");
});

test("partial refund and cancellation of the rest credit exactly the original payment once", async () => {
  const order = await placedOrder();
  await OrderService.cancelOrderItem(order.user, {
    orderId: order._id, itemId: order.items[0]._id, cancelReason: "Fixture cancellation",
  });
  await expect(OrderService.cancelOrderItem(order.user, {
    orderId: order._id, itemId: order.items[0]._id, cancelReason: "Duplicate fixture",
  })).rejects.toThrow(/already cancelled/);
  let wallet = await Wallet.findOne({ user: order.user });
  expect(wallet.balance).toBe(549);
  await OrderService.cancelOrder(order.user, { orderId: order._id, cancelReason: "Cancel remaining item" });
  await expect(OrderService.cancelOrder(order.user, { orderId: order._id, cancelReason: "Duplicate request" }))
    .rejects.toThrow(/already cancelled/);
  wallet = await Wallet.findOne({ user: order.user });
  expect(wallet.balance).toBe(600);
  expect(wallet.transactions.map(item => item.amount)).toEqual([549, 51]);
  const result = await OrderService.getOrders(String(order.user));
  expect(result.orders[0]).toMatchObject({ paymentStatus: "refunded", walletRefundedAmount: 600 });
});

test("the read-only wallet history resolves inconsistent cancellation fields and unpaid COD has no refund", async () => {
  const legacy = await placedOrder();
  await Order.updateOne({ _id: legacy._id }, { $set: { orderStatus: "cancelled", paymentStatus: "refunded" } });
  await Wallet.create({ user: legacy.user, balance: 549, transactions: [
    { type: "credit", reason: "refund", amount: 549, order: legacy._id },
  ] });
  const history = await OrderService.getOrders(String(legacy.user));
  expect(history.orders[0]).toMatchObject({ walletRefundedAmount: 549 });
  expect((await Order.findById(legacy._id)).cancelRefund.amount).toBe(0);

  const cod = await placedOrder("cod");
  await OrderService.cancelOrder(cod.user, { orderId: cod._id, cancelReason: "Unpaid order" });
  expect(await Wallet.findOne({ user: cod.user })).toBeNull();
});

test("concurrent Razorpay starts share one provider order and a late failure cannot downgrade a paid order", async () => {
  const user = id();
  const product = await productFixture();
  const address = await Address.create({ ...form, user, phone: "+919876543210", country: "India" });
  const generated = await OrderService.GenerateOrder(user, {
    addressId: address._id, isBuyNow: true, buyNowItem: { productId: product.id, quantity: 1, size: "M" },
  });
  const create = jest.spyOn(razorpay.orders, "create").mockResolvedValue({ id: "razorpay-fixture", amount: 54900, currency: "INR" });
  jest.spyOn(razorpay.orders, "fetchPayments").mockResolvedValue({ items: [] });
  const started = await Promise.allSettled([
    PaymentService.razorpayService(generated.orderId, user),
    PaymentService.razorpayService(generated.orderId, user),
  ]);
  expect(started.some(result => result.status === "fulfilled")).toBe(true);
  expect(create).toHaveBeenCalledTimes(1);
  const saved = await Order.findById(generated.orderId);
  await PaymentService.finalizeRazorpayPayment(saved, "payment-fixture");
  expect(await PaymentService.recordPaymentFailure(user, { orderId: saved._id, razorpayOrderId: "razorpay-fixture" }))
    .toMatchObject({ isPaid: true });
  expect((await Order.findById(saved._id)).paymentStatus).toBe("paid");
});
