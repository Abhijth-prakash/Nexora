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

test("admin coupon summary ignores pagination and search while totals count matches", async () => {
  const admin = await Admin.create({ name: "Coupon admin", email: "counts@example.com", password: "fixture-password" });
  const cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  await Coupon.insertMany(Array.from({ length: 8 }, (_, i) => ({
    ...attributes, code: "SALE" + i, startDate: future(-60000), isActive: i < 6, expiryDate: future(60000),
  })));
  const list = async query => (await request(app).get("/api/admin/coupon")
    .set("Cookie", cookie).query({ limit: 5, ...query }).expect(200)).body.data;
  const summary = { total: 8, active: 6 };
  const second = await list({ page: 2, filter: "active" });
  expect(second).toMatchObject({ totalCoupons: 6, totalPages: 2, summary });
  expect(second.coupons).toHaveLength(1);
  expect(await list({ search: "SALE7" })).toMatchObject({ totalCoupons: 1, summary });
  expect(await list({ search: "missing" })).toMatchObject({ coupons: [], totalCoupons: 0, summary });
});

test("coupon usage is paginated, scoped to the coupon and keeps orphaned order references", async () => {
  const { CouponRedemption } = require("../../models/Coupon");
  const admin = await Admin.create({ name: "History Admin", email: "history@example.com", password: "fixture-password" });
  const cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  const coupon = await Coupon.create({ ...attributes, code: "HISTORY", startDate: future(-60000), expiryDate: future(60000), usedCount: 9 });
  const user = new mongoose.Types.ObjectId();
  const order = new mongoose.Types.ObjectId();
  const missing = new mongoose.Types.ObjectId();
  await mongoose.connection.collection("orders").insertOne({ _id: order, orderStatus: "delivered", discountAmount: 18.75 });
  await mongoose.connection.collection("users").insertOne({ _id: user, name: "Shopper", password: "private" });
  await CouponRedemption.collection.insertMany([
    { coupon: coupon._id, order, user, redeemedAt: future(-5000) },
    { coupon: coupon._id, order: missing, user, redeemedAt: future(-10000), discountAmount: 4 },
    { coupon: new mongoose.Types.ObjectId(), order: new mongoose.Types.ObjectId(), user, discountAmount: 1 },
  ]);
  const list = (page, id = coupon.id) => request(app).get("/api/admin/coupon/" + id + "/usage")
    .query({ page, limit: 1 }).set("Cookie", cookie);
  await list(0).expect(400);
  await list(1, "bad").expect(400);
  await list(1, missing).expect(404);
  const first = (await list(1).expect(200)).body.data;
  expect(first).toMatchObject({ total: 2, totalPages: 2, records: [
    { orderId: String(order), customer: "Shopper", discountAmount: 18.75, orderStatus: "delivered" },
  ] });
  expect(JSON.stringify(first)).not.toContain("private");
  expect((await list(2).expect(200)).body.data.records[0]).toMatchObject({ orderId: String(missing), discountAmount: 4 });
  const result = await request(app).get("/api/admin/coupon").set("Cookie", cookie).expect(200);
  expect(result.body.data.coupons[0]).toMatchObject({ redemptionCount: 2, usedCount: 9 });
});

test("repeated payment confirmation records the original discount once", async () => {
  const PaymentService = require("../../services/Paymentservice");
  const { CouponRedemption } = require("../../models/Coupon");
  const coupon = await Coupon.create({ ...attributes, code: "ONCE", startDate: future(-60000), expiryDate: future(60000) });
  const order = { _id: new mongoose.Types.ObjectId(), user: new mongoose.Types.ObjectId(),
    coupon: coupon._id, discountAmount: 17.75 };
  await PaymentService.createCouponRedemption(order);
  await PaymentService.createCouponRedemption(order);
  const records = await CouponRedemption.find({ coupon: coupon._id });
  expect(records).toHaveLength(1);
  expect(records[0].discountAmount).toBe(17.75);
  expect((await Coupon.findById(coupon.id)).usedCount).toBe(1);
});

test("personal limits mark promotions without filtering them or changing checkout eligibility", async () => {
  const { CouponRedemption } = require("../../models/Coupon");
  const service = require("../../services/CouponService");
  const user = new mongoose.Types.ObjectId();
  await require("../setup/customer")(user);
  const token = require("../../utils/jwt").generateUserToken({ id: String(user) });
  const customer = () => guest().set("Cookie", "userToken=" + token).expect(200);
  const coupon = await Coupon.create({ ...attributes, code: "TWICE", isPromoted: true,
    startDate: future(-60000), expiryDate: future(60000), usageLimit: 10, perUserLimit: 2, usedCount: 1 });
  const redeem = () => CouponRedemption.create({ coupon: coupon._id, user,
    order: new mongoose.Types.ObjectId(), discountAmount: 10 });
  await redeem();
  const [offer] = (await guest()).body.data;
  expect((await customer()).body.data).toEqual([{ ...offer, alreadyRedeemed: false }]);
  expect(await service.getCouponsForUser(user)).toHaveLength(1);
  const second = await redeem();
  await Coupon.updateOne({ _id: coupon._id }, { $inc: { usedCount: 1 } });
  const response = await customer();
  expect(response.headers["cache-control"]).toBe("private, no-store");
  expect(response.body.data).toEqual([{ ...offer, alreadyRedeemed: true }]);
  expect(await service.getCouponsForUser(user)).toHaveLength(0);
  expect((await guest().set("Cookie", "userToken=invalid").expect(200)).body.data).toEqual([offer]);
  expect((await guest().query({ userId: String(user) })).body.data).toEqual([offer]);
  await service.releaseCancelledOrder({ _id: second.order, user, coupon: coupon._id, orderStatus: "cancelled" });
  expect((await customer()).body.data).toEqual([{ ...offer, alreadyRedeemed: false }]);
});
