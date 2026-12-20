const { httpFixture } = require("../setup/http");
const startHttp = httpFixture();
const express = require("express");
const config = require("../../config/config");

// Construct clients with dummy settings before loading the controllers.
config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";
process.env.GROQ_API_KEY = "test-only";

const BaseController = require("../../controllers/baseController");
const ProductController = require("../../controllers/Admin/ProductController");
const OrderController = require("../../controllers/users/orderController");
const CartController = require("../../controllers/users/cartController");
const ProductsController = require("../../controllers/users/productsController");
const UserProductService = require("../../services/UserproductService");
const ProductService = require("../../services/ProductService");
const CartService = require("../../services/cartService");
const OrderService = require("../../services/Orderservice");
const CouponService = require("../../services/CouponService");
const PaymentService = require("../../services/Paymentservice");
const { Coupon, CouponRedemption } = require("../../models/Coupon");
const Order = require("../../models/Order");
const razorpay = require("../../config/razorpay");
const { errorHandler } = require("../../middilewares/errorHandler");
const catalogUpload = require("../../middilewares/catalogUpload");
const chatSocket = require("../../sockets/chatSocket");
const escapeRegex = require("../../utils/escapeRegex");
const schemas = require("../../utils/requestValidation");
const {
  AddressValidation, Idvalidation, couponValidation, updateCouponValidation,
  loginValidate, resetPassValidation, VariantValidation,
} = require("../../utils/validation");

const id = "000000000000000000000001";
const otherId = "000000000000000000000002";

function validate(schema, input) {
  return BaseController.validateRequest(schema, input);
}

function invalid(schema, input) {
  expect(() => validate(schema, input)).toThrow(expect.objectContaining({ name: "ValidationError", statusCode: 400 }));
}

test("normalizes supported auth and address input and bounds credentials", () => {
  expect(validate(loginValidate, { email: " USER@EXAMPLE.COM ", password: "legacy" }).email).toBe("user@example.com");
  invalid(loginValidate, undefined);
  invalid(loginValidate, { email: "user@example.com", password: "x".repeat(129) });
  invalid(resetPassValidation, { token: "a".repeat(63), password: "Password1!" });
  const address = {
    fullName: "Test Customer", phone: "(415) 555-1234", address: "123 Main Street",
    city: "Example", state: "Example", country: "Canada", zipCode: "K1A 0B1", type: "Home",
  };
  expect(validate(AddressValidation, address).phone).toBe("+14155551234");
  invalid(AddressValidation, { ...address, phone: "not a phone" });
  invalid(AddressValidation, { ...address, zipCode: "$@foo!" });
});

test("checks IDs, quantities, arrays and checkout fields", () => {
  expect(validate(Idvalidation, "A".repeat(24))).toBe("A".repeat(24));
  for (const value of [undefined, "x".repeat(24), "a".repeat(23), id + "\n", { $ne: null }]) invalid(Idvalidation, value);
  expect(validate(schemas.cartItem, { productId: id, quantity: "2", variantId: null }).quantity).toBe(2);
  expect(validate(schemas.cartQuantity, { quantity: 0 }).quantity).toBe(0);
  for (const quantity of [0, -1, 1.5, true, 1000001]) invalid(schemas.cartItem, { productId: id, quantity });
  invalid(schemas.cartItem, { quantity: 1 });
  invalid(schemas.cartItem, { productId: id, price: 1 });
  invalid(schemas.cartMerge, { items: Array(101).fill({ productId: id }) });
  invalid(schemas.generateOrder, { addressId: id, isBuyNow: true });
  invalid(schemas.generateOrder, { addressId: id, isBuyNow: true, buyNowItem: null });
  invalid(schemas.generateOrder, { addressId: id, totalAmount: 1 });
  expect(validate(schemas.generateOrder, {
    addressId: id, isBuyNow: true, buyNowItem: { productId: id },
  }).buyNowItem.quantity).toBe(1);
});

test("bounds and normalizes filters, sorting, search and pagination", () => {
  const query = validate(schemas.productsQuery, {
    page: "2", limit: "12", slug: id, sort: "new", minprice: "50", maxprice: "0", brand: "",
  });
  expect(query.page).toBe(2);
  expect(query.maxprice).toBe(0);
  for (const input of [
    { page: "1.5" }, { page: "2abc" }, { limit: "0" }, { limit: "51" }, { page: ["1", "2"] },
    { sort: "constructor" }, { category: "invalid" }, { minprice: 50, maxprice: 40 },
    { brand: new Array(21).fill("Acme").join(",") },
  ]) invalid(schemas.productsQuery, input);
  invalid(schemas.adminProductsQuery, { filter: "invalid" });
  invalid(schemas.adminUsersQuery, { filter: "other" });
  invalid(schemas.adminOrdersQuery, { search: "x".repeat(121) });
  const pattern = new RegExp(escapeRegex("ACME (+)[x].*"));
  expect(pattern.test("ACME (+)[x].*")).toBeTruthy();
  expect(pattern.test("ACME xxxy")).toBeFalsy();
});

test("validates coupons, payment IDs, OTP strings and return status fields", () => {
  const coupon = {
    code: " spring ", discountType: "percentage", discountValue: 20,
    expiryDate: new Date(Date.now() + 86400000).toISOString(),
  };
  expect(validate(couponValidation, coupon).code).toBe("SPRING");
  for (const discountValue of [101, -1, 0, 1.234, "NaN"]) {
    invalid(couponValidation, { ...coupon, discountValue });
    if (discountValue !== 101) invalid(updateCouponValidation, { discountValue });
  }
  invalid(couponValidation, { ...coupon, expiryDate: "2020-01-01" });
  invalid(couponValidation, { ...coupon, discountType: "fixed", maxDiscount: 10 });
  expect(validate(updateCouponValidation, { isActive: false })).toEqual({ isActive: false });
  invalid(updateCouponValidation, { usedCount: 0 });
  const payment = {
    orderId: id, razorpay_order_id: "order_Test1", razorpay_payment_id: "pay_Test2",
    razorpay_signature: "a".repeat(64), paymentMethod: "razorpay",
  };
  expect(validate(schemas.razorpayVerification, payment)).toEqual(payment);
  invalid(schemas.razorpayVerification, { ...payment, razorpay_signature: undefined });
  invalid(schemas.razorpayVerification, { ...payment, amount: 1 });
  invalid(schemas.paymentFailure, { error: { code: "FAIL" } });
  expect(validate(schemas.codOtp, { orderId: id, otp: "012345" }).otp).toBe("012345");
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
  expect(validate(schemas.chatPayload, { message: " hello ", conversationId: id })).toEqual({
    message: "hello", conversationId: id,
  });
  expect(validate(schemas.chatPayload, { message: "x".repeat(2000) }).message.length).toBe(2000);
  const badPayloads = [null, [], {}, { message: 42 }, { message: "hello", conversationId: "bad" },
    { message: "x".repeat(2001) }, { message: "hello", userId: id }];
  for (const payload of badPayloads) await handlers.get("send-message")(payload);
  expect(events.length).toBe(badPayloads.length);
  expect(events.every(([event]) => event === "chat-error")).toBeTruthy();
  invalid(schemas.aiToolArguments.get_categories, { userId: id });
  invalid(schemas.aiToolArguments.get_my_orders.strict(), { page: "1" });
  invalid(schemas.aiToolArguments.get_products, { minPrice: 20, maxPrice: 10 });
});

test("calculates coupon previews from the authenticated cart", async () => {
  jest.spyOn(Coupon, "findById").mockImplementation(async () => ({
    _id: id, code: "SAVE", isActive: true, startDate: new Date(0),
    expiryDate: new Date(Date.now() + 86400000), usageLimit: null, perUserLimit: 1,
    minOrderAmount: 100, applicableCategories: [id], discountType: "percentage", discountValue: 10,
  }));
  jest.spyOn(CouponRedemption, "countDocuments").mockImplementation(async () => 0);
  const cart = jest.spyOn(CartService, "getCart").mockImplementation(async () => ({
    subtotal: 200, items: [{ category: id, available: true }, { category: otherId, available: false }],
  }));
  const preview = validate(schemas.couponPreview, { couponID: id, subtotal: 0, category: [otherId] });
  const result = await CouponService.validateCoupon(otherId, preview.couponID);
  expect(cart.mock.calls[0][0]).toBe(otherId);
  expect(result.finalAmount).toBe(180);
});

test("rejects mismatched Razorpay references before payment provider calls", async () => {
  const find = jest.spyOn(Order, "findOne").mockImplementation(async () => ({ _id: id, razorpayOrderId: "order_Own" }));
  const fetch = jest.spyOn(razorpay.payments, "fetch").mockImplementation(async () => { throw new Error("Unexpected provider call"); });
  const fetchPayments = jest.spyOn(razorpay.orders, "fetchPayments").mockImplementation(async () => { throw new Error("Unexpected provider call"); });
  await expect(PaymentService.verifyPayment(id, {
    orderId: otherId, razorpay_order_id: "order_Own", razorpay_payment_id: "pay_Test2",
  })).rejects.toThrow(/does not match/);
  await expect(PaymentService.recordPaymentFailure(id, {
    orderId: id, razorpayOrderId: "order_Other",
  })).rejects.toThrow(/does not match/);
  expect(find).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.length + fetchPayments.mock.calls.length).toBe(0);
});

test("returns HTTP 400 before calling services for malformed HTTP inputs", async () => {
  const add = jest.spyOn(ProductService, "addProduct").mockImplementation(async () => null);
  const stock = jest.spyOn(OrderService, "StockValidation").mockImplementation(async () => null);
  const eligibility = jest.spyOn(UserProductService, "checkReviewEligibility").mockImplementation(async () => ({ eligible: true }));
  jest.spyOn(OrderService, "orderSummary").mockImplementation(async (_user, _coupon, item) => item);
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
  const url = await startHttp(app);
  const post = (path, data) => fetch(url + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });

  for (const response of [
    await fetch(url + "/products?page=1&page=2"),
    await post("/cart", { productId: id, quantity: -1 }),
    await post("/verify", { razorpay_order_id: "order_Test" }),
    await post("/otp", { orderId: id, otp: "abc" }),
    await post("/stock", { buyNowItem: { productId: id, quantity: 1.4 } }),
  ]) expect(response.status).toBe(400);
  expect(stock).toHaveBeenCalledTimes(0);
  expect((await fetch(url + "/eligibility/invalid")).status).toBe(400);
  expect((await fetch(url + "/eligibility/" + otherId + "?variantId=invalid")).status).toBe(400);
  expect((await fetch(url + "/eligibility/" + otherId)).status).toBe(200);
  expect((await fetch(url + "/eligibility/" + otherId + "?variantId=" + id)).status).toBe(200);
  expect(eligibility.mock.calls).toEqual([
    [id, otherId, null],
    [id, otherId, id],
  ]);

  const form = new FormData();
  for (const [field, value] of Object.entries({
    name: "Catalog product", description: "Catalog description", brand: "Example",
    price: "10.5", stock: "5", category: id, subCategory: otherId, size: "[",
  })) form.set(field, value);
  const upload = () => fetch(url + "/products", { method: "POST", body: form });
  expect((await upload()).status).toBe(400);
  form.set("size", '["S","M"]');
  form.set("images", new Blob(["plain text"], { type: "image/png" }), "wrong.png");
  expect((await upload()).status).toBe(400);
  expect(add).toHaveBeenCalledTimes(0);
  form.set("images", new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: "image/png" }), "large.png");
  expect((await upload()).status).toBe(413);
  form.delete("images");
  const png = new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" });
  for (let index = 0; index < 6; index++) form.append("images", png, "test.png");
  expect((await upload()).status).toBe(400);
  form.delete("images");
  form.set("images", png, "test.png");
  expect((await upload()).status).toBe(201);
  expect(add.mock.calls[0][0].size).toEqual(["S", "M"]);
  expect(add.mock.calls[0][0].stock).toBe(5);

  expect((await post("/stock", {})).status).toBe(200);
  const summary = await fetch(url + `/summary?isBuyNow=true&productId=${id}&quantity=2`);
  expect((await summary.json()).data.quantity).toBe(2);
  const bodySummary = await post("/summary", { isBuyNow: true, buyNowItem: { productId: id, size: null } });
  expect((await bodySummary.json()).data.quantity).toBe(1);
});

test("variant prices use product precision and do not require a review rating", () => {
  const input = { color: "blue", stock: "2", price: "10.01" };
  expect(validate(VariantValidation, input)).toMatchObject({ price: 10.01, stock: 2, rating: 0 });
  invalid(VariantValidation, { ...input, price: "12.345" });
  invalid(VariantValidation, { ...input, rating: 6 });
});
