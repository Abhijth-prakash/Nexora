const express = require("express");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
const request = require("supertest");
const { Coupon } = require("../../models/Coupon");
const Admin = require("../../models/Admin");
const promotions = require("../../routes/user/CouponRoutes");
const cart = require("../../routes/user/CartRoutes");
const adminCoupons = require("../../routes/admin/Coupons");
const { generateAdminToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();

const app = express();
app.use(express.json(), cookieParser());
app.use("/api/users", promotions, cart);
app.use("/api/admin", adminCoupons);
app.use(errorHandler);
const guest = () => request(app).get("/api/users/coupons/promotions");
const future = offset => new Date(Date.now() + offset);
const attributes = {
  discountType: "percentage", discountValue: 20, minOrderAmount: 999, maxDiscount: 200,
};

beforeEach(() => Coupon.deleteMany({}));

test("returns only two opted-in, available offers in expiry order using a public projection", async () => {
  const base = { ...attributes, isPromoted: true, startDate: future(-60000), expiryDate: future(60000) };
  const category = new mongoose.Types.ObjectId();
  await Coupon.insertMany([
    { ...base, code: "SOON", description: "Summer offer", expiryDate: future(30000), applicableCategories: [category] },
    { ...base, code: "LATER", discountType: "fixed", discountValue: 150, maxDiscount: null },
    { ...base, code: "VALIDTHIRD", expiryDate: future(90000) },
    { ...base, code: "INACTIVE", isActive: false, expiryDate: future(12000) },
    { ...base, code: "EXPIRED", expiryDate: future(-1) },
    { ...base, code: "FUTURE", startDate: future(5000), expiryDate: future(15000) },
    { ...base, code: "USED", usageLimit: 2, usedCount: 2, expiryDate: future(12000) },
    { ...base, code: "PRIVATE", isPromoted: false, expiryDate: future(12000) },
  ]);
  const removed = await Coupon.create({ ...base, code: "DELETED", expiryDate: future(10000) });
  await Coupon.findByIdAndDelete(removed.id);
  const { isPromoted, ...legacy } = base;
  await Coupon.collection.insertOne({ ...legacy, code: "LEGACY", isActive: true, expiryDate: future(10000) });

  const response = await guest().expect(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body.data.map(coupon => coupon.code)).toEqual(["SOON", "LATER"]);
  expect(response.body.data[0]).toEqual({
    ...attributes, code: "SOON", description: "Summer offer",
    expiryDate: expect.any(String), categoryRestricted: true,
  });
  expect(response.body.data[1]).toMatchObject({ discountType: "fixed", discountValue: 150, categoryRestricted: false });
  await request(app).get("/api/users/cart/coupons").expect(401);
});

test("defaults to private for promotion and publishes only after an admin opts in", async () => {
  const admin = await Admin.create({ name: "Test Merchandiser", email: "merchandising@example.com", password: "fixture-password" });
  const cookie = `adminToken=${generateAdminToken({ id: admin.id, email: admin.email })}`;
  await request(app).post("/api/admin/coupon").set("Cookie", cookie).send({
    ...attributes, code: "NEWPROMO", expiryDate: future(60000).toISOString(),
  }).expect(201);
  const coupon = await Coupon.findOne({ code: "NEWPROMO" });
  expect(coupon.isPromoted).toBe(false);
  expect((await guest().expect(200)).body.data).toEqual([]);

  const edit = patch => request(app).patch(`/api/admin/coupon/${coupon.id}`).set("Cookie", cookie).send(patch);
  await edit({ isPromoted: true }).expect(200);
  expect((await guest().expect(200)).body.data.map(item => item.code)).toEqual(["NEWPROMO"]);
  await edit({ isPromoted: false }).expect(200);
  expect((await guest().expect(200)).body.data).toEqual([]);
  expect((await Coupon.findById(coupon.id)).isActive).toBe(true);
});

test("global and individual limits persist independently through admin edits", async () => {
  const admin = await Admin.create({ name: "Test Admin", email: "limits@example.com", password: "fixture-password" });
  const cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  await request(app).post("/api/admin/coupon").set("Cookie", cookie).send({
    ...attributes, code: "LIMITS", expiryDate: future(60000).toISOString(), usageLimit: 10, perUserLimit: 2,
  }).expect(201);
  const coupon = await Coupon.findOne({ code: "LIMITS" });
  expect(coupon).toMatchObject({ usageLimit: 10, perUserLimit: 2 });
  const edit = patch => request(app).patch("/api/admin/coupon/" + coupon.id).set("Cookie", cookie).send(patch);
  await edit({ isPromoted: true }).expect(200);
  expect(await Coupon.findById(coupon.id)).toMatchObject({ usageLimit: 10, perUserLimit: 2 });
  await edit({ usageLimit: null }).expect(200);
  expect(await Coupon.findById(coupon.id)).toMatchObject({ usageLimit: null, perUserLimit: 2 });
  await edit({ perUserLimit: 4 }).expect(200);
  for (const field of ["usageLimit", "perUserLimit"]) {
    for (const value of [0, -1, 1.5, 1000001, ""]) await edit({ [field]: value }).expect(400);
  }
  expect(await Coupon.findById(coupon.id)).toMatchObject({ usageLimit: null, perUserLimit: 4 });
});
