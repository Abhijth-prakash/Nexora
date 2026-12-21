const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const mongoose = require("mongoose");
const contactRoutes = require("../../routes/user/ContactRoutes");
const concernRoutes = require("../../routes/admin/Concerns");
const { errorHandler, notFound } = require("../../middilewares/errorHandler");
const { CustomerConcern } = require("../../models/CustomerConcern");
const Admin = require("../../models/Admin");
const { generateAdminToken, generateUserToken } = require("../../utils/jwt");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();

const app = express();
app.set("trust proxy", "loopback");
app.use(express.json(), cookieParser());
app.use("/api", contactRoutes);
app.use("/api/admin", concernRoutes);
app.use(notFound, errorHandler);

const payload = {
  username: "  Test Customer  ", email: "Shopper@example.com", concernType: "Order Related",
  message: "  Please check the status of my order.  ",
};
let adminCookie;
let userCookie;
let userId;
let nextIp = 1;
const client = () => request(app);
function submit(data = payload, ip = `192.0.2.${nextIp++}`) {
  return client().post("/api/contact").set("X-Forwarded-For", ip).send(data);
}
function admin(method, path) {
  return client()[method](`/api/admin/concerns${path}`).set("Cookie", adminCookie);
}

beforeAll(async () => {
  const admin = await Admin.create({ name: "Support Admin", email: "admin@example.com", password: "test-only-password" });
  adminCookie = `adminToken=${generateAdminToken({ id: admin.id, email: admin.email })}`;
  userId = new mongoose.Types.ObjectId();
  userCookie = `userToken=${generateUserToken({ id: String(userId) })}`;
});

beforeEach(() => CustomerConcern.deleteMany({}));

test("accepts a guest and a verified customer, trims input and returns no customer details", async () => {
  for (const cookie of ["", userCookie]) {
    const response = await submit().set("Cookie", cookie).expect(201);
    expect(response.body).toMatchObject({ success: true, data: null });
  }
  const records = await CustomerConcern.find().sort({ _id: 1 }).lean();
  expect(records).toHaveLength(2);
  expect(records[0]).toMatchObject({
    username: "Test Customer", email: "shopper@example.com", message: "Please check the status of my order.",
    concernType: "Order Related", status: "pending", isRead: false,
  });
  expect(records[0].userId).toBeUndefined();
  expect(String(records[1].userId)).toBe(String(userId));
  expect(records[1].createdAt).toBeInstanceOf(Date);
  await client().get("/api/contact").expect(404);
});

test.each([
  { email: "invalid" }, { username: "" }, { concernType: "Injected" }, { message: "short" },
  { message: "x".repeat(1001) }, { userId: "507f1f77bcf86cd799439011", status: "resolved" },
  { email: { $ne: null } },
])("rejects invalid or unexpected input %j", async patch => {
  await submit({ ...payload, ...patch }).expect(400);
  expect(await CustomerConcern.countDocuments()).toBe(0);
});

test("limits the sixth contact request from the same IP", async () => {
  for (let index = 0; index < 5; index++) await submit(payload, "198.51.100.21").expect(201);
  const response = await submit(payload, "198.51.100.21").expect(429);
  expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
  await submit(payload, "198.51.100.22").expect(201);
});

test("rejects unauthenticated and customer-only requests, and validates concern IDs", async () => {
  for (const [method, path] of [["get", ""], ["get", "/bad"], ["patch", "/bad/read"], ["patch", "/bad/status"]]) {
    await client()[method](`/api/admin/concerns${path}`).expect(401);
    await client()[method](`/api/admin/concerns${path}`).set("Cookie", userCookie).expect(401);
  }
  await admin("get", "/bad").expect(400);
  await admin("get", "/507f1f77bcf86cd799439011").expect(404);
});

test("paginates and filters while returning global summary counts", async () => {
  const [first, second, third] = await CustomerConcern.insertMany([
    { ...payload, username: "Earlier", createdAt: new Date("2026-01-01") },
    { ...payload, username: "Later", createdAt: new Date("2026-01-02") },
    { ...payload, username: "Other", concernType: "Payment Issue", status: "resolved", isRead: true, createdAt: new Date("2026-01-03") },
  ]);
  const response = await admin("get", "").query({
    page: 2, limit: 1, search: "CHECK THE STATUS", concernType: "Order Related", status: "pending", read: "unread",
  }).expect(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body.data).toMatchObject({
    page: 2, totalPages: 2, total: 2,
    concerns: [{ _id: first.id, preview: "Please check the status of my order." }],
    summary: { total: 3, unread: 2, pending: 2, resolved: 1 },
  });
  expect(response.body.data.concerns[0]).not.toHaveProperty("message");
  expect(response.body.data.concerns[0]._id).not.toBe(second.id);
  const oldest = await admin("get", "").query({ sort: "oldest", limit: 1 }).expect(200);
  expect(oldest.body.data.concerns[0]._id).toBe(first.id);
  expect((await admin("get", "").query({ read: "read" }).expect(200)).body.data.concerns[0]._id).toBe(third.id);
  expect((await admin("get", "").query({ search: ".*" }).expect(200)).body.data.total).toBe(0);
});

test("returns details, marks a concern read, and preserves the original resolution timestamp", async () => {
  const concern = await CustomerConcern.create(payload);
  const path = `/${concern.id}`;
  const details = await admin("get", path).expect(200);
  expect(details.body.data).toMatchObject({ message: "Please check the status of my order.", isRead: false });
  expect((await admin("patch", path + "/read").expect(200)).body.data.isRead).toBe(true);
  await admin("patch", path + "/status").send({ status: "invalid" }).expect(400);
  await admin("patch", path + "/status").send({ status: "resolved", isRead: false }).expect(400);
  const change = status => admin("patch", path + "/status").send({ status }).expect(200);
  const resolved = await change("resolved");
  expect(Date.parse(resolved.body.data.resolvedAt)).toBeGreaterThan(0);
  expect((await change("resolved")).body.data.resolvedAt).toBe(resolved.body.data.resolvedAt);
  const reopened = await change("in_progress");
  expect(reopened.body.data.status).toBe("in_progress");
  expect(reopened.body.data).not.toHaveProperty("resolvedAt");
});

test("sanitizes datastore failures", async () => {
  jest.spyOn(CustomerConcern, "create").mockRejectedValueOnce(new Error("private database error"));
  const response = await submit().expect(500);
  expect(response.body.error.code).toBe("INTERNAL_ERROR");
  expect(JSON.stringify(response.body)).not.toContain("private database error");
});

beforeAll(() => Promise.all([userId].map(require("../setup/customer"))));
