const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { Types } = require("mongoose");
const { Coupon, CouponRedemption } = require("../../models/Coupon");
const Cart = require("../../models/Cart");
const Product = require("../../models/Product");
const { generateUserToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const { mongoFixture } = require("../setup/mongo");
const cartRoutes = require("../../routes/user/CartRoutes");
const orderRoutes = require("../../routes/user/orderRoutes");

mongoFixture();
const app = express();
app.use(express.json(), cookieParser());
app.use("/users", cartRoutes, orderRoutes);
app.use(errorHandler);
const id = () => new Types.ObjectId();
const user = id();
const cookie = `userToken=${generateUserToken({ id: String(user) })}`;
const preview = body => request(app).post("/users/cart/coupons").set("Cookie", cookie).send(body);
const summary = couponId => request(app).get("/users/order/orderSummary").set("Cookie", cookie).query({ couponId });
const category = id();
let product, coupon, buyNowItem;
beforeAll(async () => {
  product = await Product.create({ name: "Runner", brand: "Fixture", category, subCategory: id(),
    description: "Fixture", price: 400, stock: 4, variants: [{ price: 250, color: "blue", stock: 3, size: ["M"] }] });
  buyNowItem = { productId: product.id, variantId: product.variants[0].id, size: "M", quantity: 2 };
  coupon = await Coupon.create({ code: "SAVE", discountType: "percentage", discountValue: 10,
    minOrderAmount: 500, maxDiscount: 60, applicableCategories: [category],
    startDate: new Date(0), expiryDate: new Date(Date.now() + 600000) });
});
beforeEach(async () => {
  await Cart.deleteMany({});
  await Cart.create({ user, items: [{ product: product._id, quantity: 1 }] });
});

test("manual and listed coupons use persisted quantities, ignore forged totals and enforce the minimum", async () => {
  const denied = await preview({ code: " save ", subtotal: 10000, category: [String(category)] }).expect(400);
  expect(denied.body.error.message).toMatch(/₹100\.00 more/);
  await summary(coupon.id).expect(400);
  await Cart.updateOne({ user }, { "items.0.quantity": 2 });
  for (const body of [{ code: " save " }, { couponID: coupon.id }]) {
    expect((await preview(body).expect(200)).body.data).toMatchObject({
      coupon: { _id: coupon.id, code: "SAVE" }, discount: 60, finalAmount: 740,
    });
  }
  expect((await summary(coupon.id).expect(200)).body.data).toMatchObject({ subtotal: 800, discount: 60, finalAmount: 740 });
});

test("Buy Now uses the exact variant subtotal independent of the cart and rejects extra item fields", async () => {
  const result = await preview({ code: "SAVE", buyNowItem }).expect(200);
  expect(result.body.data).toMatchObject({ subtotal: 500, discount: 50, finalAmount: 450 });
  const order = await request(app).post("/users/order/orderSummary").set("Cookie", cookie)
    .send({ isBuyNow: true, buyNowItem, couponId: coupon.id }).expect(200);
  expect(order.body.data).toEqual(result.body.data);
  await preview({ code: "SAVE", buyNowItem: { ...buyNowItem, quantity: 1 } }).expect(400);
  await preview({ code: "SAVE", buyNowItem: { ...buyNowItem, price: 999 } }).expect(400);
});

test("a restricted coupon cannot discount a mixed-category order through either endpoint", async () => {
  const other = await Product.create({ name: "Other", brand: "Fixture", category: id(), subCategory: id(),
    description: "Fixture", price: 600, stock: 3 });
  await Cart.updateOne({ user }, { $push: { items: { product: other._id, quantity: 1 } } });
  await preview({ code: "SAVE" }).expect(409);
  await summary(coupon.id).expect(409);
  await preview({ code: "SAVE", buyNowItem: { productId: other.id } }).expect(409);
});

test("invalid codes, disabled offers, expired offers and redemption limits cannot be bypassed", async () => {
  await preview({ code: "missing" }).expect(404);
  await preview({ code: " " }).expect(400);
  await preview({ code: "SAVE", couponID: coupon.id }).expect(400);
  await preview({ code: { $ne: null } }).expect(400);
  for (const [code, fields] of [["OLD", { expiryDate: new Date(1) }], ["OFF", { isActive: false }], ["USED", {}]]) {
    const offer = await Coupon.create({ code, discountType: "fixed", discountValue: 10,
      startDate: new Date(0), expiryDate: new Date(Date.now() + 600000), ...fields });
    if (code === "USED") await CouponRedemption.create({ coupon: offer._id, user, order: id(), discountAmount: 10 });
    await preview({ code }).expect(code === "USED" ? 409 : 400);
  }
});

test("a two-use customer allowance works independently of the store-wide cap", async () => {
  const offer = await Coupon.create({ code: "TWICE", discountType: "fixed", discountValue: 10,
    usageLimit: 3, perUserLimit: 2, startDate: new Date(0), expiryDate: new Date(Date.now() + 600000) });
  const redeem = async () => {
    await CouponRedemption.create({ coupon: offer._id, user, order: id(), discountAmount: 10 });
    await Coupon.updateOne({ _id: offer._id }, { $inc: { usedCount: 1 } });
  };
  await redeem();
  await preview({ code: offer.code }).expect(200);
  await preview({ couponID: offer.id, buyNowItem }).expect(200);
  await redeem();
  const personal = await preview({ code: offer.code }).expect(409);
  expect(personal.body.error.message).toMatch(/you have already/i);
  await Coupon.updateOne({ _id: offer._id }, { usageLimit: 2, perUserLimit: 3 });
  const global = await preview({ couponID: offer.id, buyNowItem }).expect(409);
  expect(global.body.error.message).toMatch(/coupon usage limit has been reached/i);
});

beforeAll(() => Promise.all([user].map(require("../setup/customer"))));
