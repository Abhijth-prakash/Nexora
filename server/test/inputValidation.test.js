const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const express = require("express");
const config = require("../config/config");

// Construct clients with dummy settings before loading the controllers.
config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";
process.env.GROQ_API_KEY = "test-only";

const BaseController = require("../controllers/baseController");
const ProductController = require("../controllers/Admin/ProductController");
const OrderController = require("../controllers/users/orderController");
const CartController = require("../controllers/users/cartController");
const ProductsController = require("../controllers/users/productsController");
const UserProductService = require("../services/UserproductService");
const ProductService = require("../services/ProductService");
const CartService = require("../services/cartService");
const OrderService = require("../services/Orderservice");
const CouponService = require("../services/CouponService");
const PaymentService = require("../services/Paymentservice");
const { Coupon, CouponRedemption } = require("../models/Coupon");
const Order = require("../models/Order");
const razorpay = require("../config/razorpay");
const { errorHandler } = require("../middilewares/errorHandler");
const catalogUpload = require("../middilewares/catalogUpload");
const chatSocket = require("../sockets/chatSocket");
const escapeRegex = require("../utils/escapeRegex");
const schemas = require("../utils/requestValidation");
const {
  AddressValidation, Idvalidation, couponValidation, updateCouponValidation,
  loginValidate, resetPassValidation,
} = require("../utils/validation");

const id = "000000000000000000000001";
const otherId = "000000000000000000000002";

function validate(schema, input) {
  return BaseController.validateRequest(schema, input);
}

function invalid(schema, input) {
  assert.throws(() => validate(schema, input), { name: "ValidationError", statusCode: 400 });
}

test("normalizes supported auth and address input and bounds credentials", () => {
  assert.equal(validate(loginValidate, { email: " USER@EXAMPLE.COM ", password: "legacy" }).email, "user@example.com");
  invalid(loginValidate, undefined);
  invalid(loginValidate, { email: "user@example.com", password: "x".repeat(129) });
  invalid(resetPassValidation, { token: "a".repeat(63), password: "Password1!" });
  const address = {
    fullName: "Test Customer", phone: "(415) 555-1234", address: "123 Main Street",
    city: "Example", state: "Example", country: "Canada", zipCode: "K1A 0B1", type: "Home",
  };
  assert.equal(validate(AddressValidation, address).phone, "4155551234");
  invalid(AddressValidation, { ...address, phone: "not a phone" });
  invalid(AddressValidation, { ...address, zipCode: "$@foo!" });
});

test("checks IDs, quantities, arrays and checkout fields", () => {
  assert.equal(validate(Idvalidation, "A".repeat(24)), "A".repeat(24));
  for (const value of [undefined, "x".repeat(24), "a".repeat(23), id + "\n", { $ne: null }]) invalid(Idvalidation, value);
  assert.equal(validate(schemas.cartItem, { productId: id, quantity: "2", variantId: null }).quantity, 2);
  assert.equal(validate(schemas.cartQuantity, { quantity: 0 }).quantity, 0);
  for (const quantity of [0, -1, 1.5, true, 1000001]) invalid(schemas.cartItem, { productId: id, quantity });
  invalid(schemas.cartItem, { quantity: 1 });
  invalid(schemas.cartItem, { productId: id, price: 1 });
  invalid(schemas.cartMerge, { items: Array(101).fill({ productId: id }) });
  invalid(schemas.generateOrder, { addressId: id, isBuyNow: true });
  invalid(schemas.generateOrder, { addressId: id, isBuyNow: true, buyNowItem: null });
  invalid(schemas.generateOrder, { addressId: id, totalAmount: 1 });
  assert.equal(validate(schemas.generateOrder, {
    addressId: id, isBuyNow: true, buyNowItem: { productId: id },
  }).buyNowItem.quantity, 1);
});

test("bounds and normalizes filters, sorting, search and pagination", () => {
  const query = validate(schemas.productsQuery, {
    page: "2", limit: "12", slug: id, sort: "new", minprice: "50", maxprice: "0", brand: "",
  });
  assert.equal(query.page, 2);
  assert.equal(query.maxprice, 0);
  for (const input of [
    { page: "1.5" }, { page: "2abc" }, { limit: "0" }, { limit: "51" }, { page: ["1", "2"] },
    { sort: "constructor" }, { category: "invalid" }, { minprice: 50, maxprice: 40 },
    { brand: new Array(21).fill("Acme").join(",") },
  ]) invalid(schemas.productsQuery, input);
  invalid(schemas.adminProductsQuery, { filter: "invalid" });
  invalid(schemas.adminUsersQuery, { filter: "other" });
  invalid(schemas.adminOrdersQuery, { search: "x".repeat(121) });
  const pattern = new RegExp(escapeRegex("ACME (+)[x].*"));
  assert.ok(pattern.test("ACME (+)[x].*"));
  assert.ok(!pattern.test("ACME xxxy"));
});

test("validates coupons, payment IDs, OTP strings and return status fields", () => {
  const coupon = {
    code: " spring ", discountType: "percentage", discountValue: 20,
    expiryDate: new Date(Date.now() + 86400000).toISOString(),
  };
  assert.equal(validate(couponValidation, coupon).code, "SPRING");
  invalid(couponValidation, { ...coupon, discountValue: 101 });
  invalid(couponValidation, { ...coupon, expiryDate: "2020-01-01" });
  invalid(couponValidation, { ...coupon, discountType: "fixed", maxDiscount: 10 });
  assert.deepEqual(validate(updateCouponValidation, { isActive: false }), { isActive: false });
  invalid(updateCouponValidation, { usedCount: 0 });
  const payment = {
    orderId: id, razorpay_order_id: "order_Test1", razorpay_payment_id: "pay_Test2",
    razorpay_signature: "a".repeat(64), paymentMethod: "razorpay",
  };
  assert.deepEqual(validate(schemas.razorpayVerification, payment), payment);
  invalid(schemas.razorpayVerification, { ...payment, razorpay_signature: undefined });
  invalid(schemas.razorpayVerification, { ...payment, amount: 1 });
  invalid(schemas.paymentFailure, { error: { code: "FAIL" } });
  assert.equal(validate(schemas.codOtp, { orderId: id, otp: "012345" }).otp, "012345");
  invalid(schemas.codOtp, { orderId: id, otp: 123456 });
  invalid(schemas.returnStatus, { status: "rejected", rejectionReason: "   " });
});

test("validates chat messages and emits chat-error for bad socket input", async () => {
  const handlers = new Map();
  const events = [];
  chatSocket({
    on: (event, listener) => handlers.set(event, listener),
    emit: (...event) => events.push(event),
  });
  assert.deepEqual(validate(schemas.chatPayload, { message: " hello ", conversationId: id }), {
    message: "hello", conversationId: id,
  });
  assert.equal(validate(schemas.chatPayload, { message: "x".repeat(2000) }).message.length, 2000);
  const badPayloads = [null, [], {}, { message: 42 }, { message: "hello", conversationId: "bad" },
    { message: "x".repeat(2001) }, { message: "hello", userId: id }];
  for (const payload of badPayloads) await handlers.get("send-message")(payload);
  assert.equal(events.length, badPayloads.length);
  assert.ok(events.every(([event]) => event === "chat-error"));
  invalid(schemas.aiToolArguments.get_categories, { userId: id });
  invalid(schemas.aiToolArguments.get_my_orders.strict(), { page: "1" });
  invalid(schemas.aiToolArguments.get_products, { minPrice: 20, maxPrice: 10 });
});

test("calculates coupon previews from the authenticated cart", async t => {
  t.mock.method(Coupon, "findById", async () => ({
    _id: id, code: "SAVE", isActive: true, startDate: new Date(0),
    expiryDate: new Date(Date.now() + 86400000), usageLimit: null, perUserLimit: 1,
    minOrderAmount: 100, applicableCategories: [id], discountType: "percentage", discountValue: 10,
  }));
  t.mock.method(CouponRedemption, "countDocuments", async () => 0);
  const cart = t.mock.method(CartService, "getCart", async () => ({
    subtotal: 200, items: [{ category: id, available: true }, { category: otherId, available: false }],
  }));
  const preview = validate(schemas.couponPreview, { couponID: id, subtotal: 0, category: [otherId] });
  const result = await CouponService.validateCoupon(otherId, preview.couponID);
  assert.equal(cart.mock.calls[0].arguments[0], otherId);
  assert.equal(result.finalAmount, 180);
});

test("rejects mismatched Razorpay references before payment provider calls", async t => {
  const find = t.mock.method(Order, "findOne", async () => ({ _id: id, razorpayOrderId: "order_Own" }));
  const fetch = t.mock.method(razorpay.payments, "fetch", async () => assert.fail("Unexpected provider call"));
  const fetchPayments = t.mock.method(razorpay.orders, "fetchPayments", async () => assert.fail("Unexpected provider call"));
  await assert.rejects(PaymentService.verifyPayment(id, {
    orderId: otherId, razorpay_order_id: "order_Own", razorpay_payment_id: "pay_Test2",
  }), /does not match/);
  await assert.rejects(PaymentService.recordPaymentFailure(id, {
    orderId: id, razorpayOrderId: "order_Other",
  }), /does not match/);
  assert.equal(find.mock.calls.length, 2);
  assert.equal(fetch.mock.calls.length + fetchPayments.mock.calls.length, 0);
});

test("returns HTTP 400 before calling services for malformed HTTP inputs", async t => {
  const add = t.mock.method(ProductService, "addProduct", async () => null);
  const stock = t.mock.method(OrderService, "StockValidation", async () => null);
  const eligibility = t.mock.method(UserProductService, "checkReviewEligibility", async () => ({ eligible: true }));
  t.mock.method(OrderService, "orderSummary", async (_user, _coupon, item) => item);
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.userId = id; next(); });
  app.post("/products", catalogUpload("images", 5), ProductController.addProduct);
  app.get("/products", ProductsController.getProducts);
  app.get("/eligibility/:productId", ProductsController.checkEligible);
  app.post("/stock", OrderController.StockValidation);
  app.get("/summary", OrderController.orderSummary);
  app.post("/summary", OrderController.orderSummary);
  app.post("/cart", CartController.addtoCart);
  app.post("/verify", OrderController.verifyPayment);
  app.post("/otp", OrderController.verifyCodOtp);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (path, data) => fetch(url + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });

  for (const response of [
    await fetch(url + "/products?page=1&page=2"),
    await post("/cart", { productId: id, quantity: -1 }),
    await post("/verify", { razorpay_order_id: "order_Test" }),
    await post("/otp", { orderId: id, otp: "abc" }),
    await post("/stock", { buyNowItem: { productId: id, quantity: 1.4 } }),
  ]) assert.equal(response.status, 400, await response.text());
  assert.equal(stock.mock.calls.length, 0);
  assert.equal((await fetch(url + "/eligibility/invalid")).status, 400);
  assert.equal((await fetch(url + "/eligibility/" + otherId + "?variantId=invalid")).status, 400);
  assert.equal((await fetch(url + "/eligibility/" + otherId)).status, 200);
  assert.equal((await fetch(url + "/eligibility/" + otherId + "?variantId=" + id)).status, 200);
  assert.deepEqual(eligibility.mock.calls.map(call => call.arguments), [
    [id, otherId, null],
    [id, otherId, id],
  ]);

  const form = new FormData();
  for (const [field, value] of Object.entries({
    name: "Catalog product", description: "Catalog description", brand: "Example",
    price: "10.5", stock: "5", category: id, subCategory: otherId, size: "[",
  })) form.set(field, value);
  const upload = () => fetch(url + "/products", { method: "POST", body: form });
  assert.equal((await upload()).status, 400);
  form.set("size", '["S","M"]');
  form.set("images", new Blob(["plain text"], { type: "image/png" }), "wrong.png");
  assert.equal((await upload()).status, 400);
  assert.equal(add.mock.calls.length, 0);
  form.set("images", new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: "image/png" }), "large.png");
  assert.equal((await upload()).status, 413);
  form.delete("images");
  const png = new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" });
  for (let index = 0; index < 6; index++) form.append("images", png, "test.png");
  assert.equal((await upload()).status, 400);
  form.delete("images");
  form.set("images", png, "test.png");
  assert.equal((await upload()).status, 201);
  assert.deepEqual(add.mock.calls[0].arguments[0].size, ["S", "M"]);
  assert.equal(add.mock.calls[0].arguments[0].stock, 5);

  assert.equal((await post("/stock", {})).status, 200);
  const summary = await fetch(url + `/summary?isBuyNow=true&productId=${id}&quantity=2`);
  assert.equal((await summary.json()).data.quantity, 2);
  const bodySummary = await post("/summary", { isBuyNow: true, buyNowItem: { productId: id, size: null } });
  assert.equal((await bodySummary.json()).data.quantity, 1);
});
