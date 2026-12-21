const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const mongoose = require("mongoose");
const Product = require("../../models/Product");
const Wishlist = require("../../models/Wishlist");
const { Coupon } = require("../../models/Coupon");
const { generateUserToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const routes = require("../../routes/user/WishlistRoutes");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();
const path = "/api/users/wishlist";
const app = express();
app.use(express.json(), cookieParser());
app.use(path, routes);
app.use(errorHandler);
const id = () => new mongoose.Types.ObjectId().toString();
const owner = id();
const other = id();
const auth = (method, suffix = "", user = owner) =>
  request(app)[method](path + suffix).set("Cookie", `userToken=${generateUserToken({ id: user })}`);
let productId, variantId;

beforeEach(async () => {
  await Wishlist.deleteMany({});
  const product = await Product.create({
    name: "Runner", brand: "Nexora", description: "Fixture", category: id(), subCategory: id(),
    price: 450, stock: 4, images: ["base.jpg"], size: ["M"],
    variants: [{ color: "blue", stock: 2, price: 500, images: ["blue.jpg"] }],
  });
  productId = product.id;
  variantId = product.variants[0].id;
});

test.each([["get", ""], ["post", ""], ["patch", "/" + id()], ["get", "/status/" + id()]])(
  "%s %s requires authentication", async (method, suffix) => {
    await request(app)[method](path + suffix).expect("Cache-Control", "private, no-store").expect(401);
  }
);

test("strict validation rejects forged ownership, malformed IDs and unknown selections", async () => {
  for (const body of [{}, { productId: "bad" }, { productId, variantId: "bad" }, { productId, user: other }, { productId, price: 1 }]) {
    await auth("post").send(body).expect(400);
  }
  await auth("post").send({ productId: id() }).expect(404);
  await auth("post").send({ productId, variantId: id() }).expect(404);
  await auth("get", "/status/bad").expect(400);
  await auth("get", `/status/${productId}?variantId=bad`).expect(400);
  await auth("patch", "/bad").expect(400);
  await auth("get", "?limit=0").expect(400);
  await auth("get", "?user=" + other).expect(400);
  expect(await Wishlist.countDocuments()).toBe(0);
});

test("concurrent and repeated adds return one identity per user, product and variant", async () => {
  const adds = await Promise.all(Array.from({ length: 6 }, () => auth("post").send({ productId, variantId })));
  expect(adds.map(r => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
  expect(new Set(adds.map(r => r.body.data._id)).size).toBe(1);
  await auth("post").send({ productId }).expect(201);
  await auth("post").send({ productId, variantId: null }).expect(200);
  await auth("post", "", other).send({ productId }).expect(201);
  expect(await Wishlist.countDocuments({ user: owner })).toBe(2);
});

test("empty list, scoped status and removal isolate customers and selections", async () => {
  expect((await auth("get").expect(200)).body.data).toEqual([]);
  const base = (await auth("post").send({ productId }).expect(201)).body.data;
  const variant = (await auth("post").send({ productId, variantId }).expect(201)).body.data;
  const status = `/status/${productId}`;
  expect((await auth("get", status)).body.data).toEqual({ isWishlisted: true, itemId: base._id });
  expect((await auth("get", status + "?variantId=" + variantId)).body.data.itemId).toBe(variant._id);
  expect((await auth("get", status, other)).body.data).toEqual({ isWishlisted: false });
  expect((await auth("get", "", other)).body.data).toEqual([]);
  await auth("patch", "/" + base._id, other).expect(404);
  await auth("patch", "/" + base._id).expect(200);
  await auth("patch", "/" + base._id).expect(404);
  expect((await auth("get", status)).body.data.isWishlisted).toBe(false);
  expect((await auth("get")).body.data.map(item => item._id)).toEqual([variant._id]);
});

test("reads current product, variant, stock and coupon terms and safely handles unavailable items", async () => {
  await auth("post").send({ productId }).expect(201);
  await auth("post").send({ productId, variantId }).expect(201);
  await Product.updateOne({ _id: productId }, { "variants.0.price": 600, "variants.0.stock": 0 });
  await Coupon.create({ code: "SAVE", discountType: "percentage", discountValue: 10,
    minOrderAmount: 550, startDate: new Date(0), expiryDate: new Date(Date.now() + 60000) });
  const items = (await auth("get").expect(200)).body.data;
  expect(items).toHaveLength(2);
  expect(items.find(i => i.variantId)).toMatchObject({
    price: 600, stock: 0, sizes: ["M"], image: "blue.jpg", color: "blue",
    offers: [{ code: "SAVE", discountValue: 10 }],
  });
  expect(items.find(i => !i.variantId)).toMatchObject({ price: 450, stock: 4, offers: [] });
  expect((await auth("get", "?page=2&limit=1")).body.data).toEqual([items[1]]);
  await Product.updateOne({ _id: productId }, { variants: [] });
  expect((await auth("get")).body.data.find(i => i.variantId).available).toBe(false);
  await Product.updateOne({ _id: productId }, { visible: false });
  await auth("post").send({ productId }).expect(404);
  for (const item of (await auth("get")).body.data) {
    expect(item.available).toBe(false);
    expect(item.name).toBeUndefined();
  }
  await Product.deleteOne({ _id: productId });
  expect((await auth("get")).body.data[0].available).toBe(false);
  await auth("patch", "/" + items[0]._id).expect(200);
});

beforeAll(() => Promise.all([owner, other].map(require("../setup/customer"))));
