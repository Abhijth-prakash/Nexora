const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const config = require("../../config/config");
const { generateUserToken, generateAdminToken } = require("../../utils/jwt");
const { errorHandler, notFound } = require("../../middilewares/errorHandler");
const Admin = require("../../models/Admin");
const setupRoutes = require("../../routes");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();
const app = express();
app.use(express.json(), cookieParser());
setupRoutes(app);
app.use(notFound, errorHandler);

const catalog = [
  "get /products", "get /products/id", "post /products", "patch /products/visible",
  "delete /products/id", "patch /products/id", "post /products/id/variant",
  "delete /products/id/variant", "get /category/all", "post /category",
  "patch /category/id", "delete /category/id",
];
const privateRoutes = [
  ...catalog, "get /session", "get /logout",
  "get /users/view", "post /users/block", "post /users/unblock",
  "get /category", "get /category/id", "post /category/id/subcategories",
  "post /category/hide/id", "post /category/unhide/id", "delete /category/subCategory/id/sub",
  "delete /banners/id", "patch /category/id/subcategories/sub", "get /coupon/id/usage",
  "get /banners", "post /banners", "patch /banners/id", "patch /banners/id/visible",
  "get /concerns", "get /concerns/id", "patch /concerns/id/read", "patch /concerns/id/status",
  "post /concerns/id/reply", "post /coupon", "get /coupon", "get /coupon/id",
  "patch /coupon/id/toggle", "patch /coupon/id", "delete /coupon/id",
  "get /orders/report", "get /orders", "patch /orders/id/status", "patch /orders/id/cod-collection", "post /return/id/status", "get /returns",
];
const credentials = { email: "admin@example.com", password: "TestOnly123!" };
let admin;
let customerToken;
beforeAll(async () => {
  admin = await Admin.create({ ...credentials, name: "Test Admin", resetToken: "private" });
  // Use the same subject to ensure token separation is independent of the ID lookup.
  customerToken = generateUserToken({ id: admin.id, email: admin.email });
});

test.each(privateRoutes)("%s requires an admin cookie before validation or controller work", async route => {
  const [method, path] = route.split(" ");
  for (const cookie of ["", `userToken=${customerToken}`, `adminToken=${customerToken}`]) {
    await request(app)[method](`/api/admin${path}`).set("Cookie", cookie)
      .expect("Cache-Control", /no-store/).expect(401);
  }
});

test.each(catalog)("development route %s is absent", async route => {
  const [method, path] = route.split(" ");
  await request(app)[method](`/api/test${path}`).expect(404);
});

test("invalid, expired, malformed and unknown admin identities are rejected", async () => {
  for (const token of [
    "invalid", jwt.sign({ id: admin.id }, config.JWT.ADMIN_SECRET),
    jwt.sign({ id: admin.id }, config.JWT.ADMIN_SECRET, { expiresIn: -5 }),
    generateAdminToken({ id: "invalid" }), generateAdminToken({ id: "111111111111111111111111" }),
  ]) {
    await request(app).get("/api/admin/session").set("Cookie", `adminToken=${token}`).expect(401);
  }
});

test("login restores a safe admin profile, checks membership once and clears the cookie on logout", async () => {
  const login = await request(app).post("/api/admin/login").send(credentials).expect(200);
  const cookie = login.headers["set-cookie"][0];
  expect(cookie).toMatch(/HttpOnly/);
  const session = await request(app).get("/api/admin/session").set("Cookie", cookie.split(";")[0])
    .expect("Cache-Control", /no-store/).expect(200);
  expect(session.body.data.expiresAt).toBeGreaterThan(Date.now());
  expect(session.body.data.admin).toEqual(login.body.data.admin);
  expect(Object.keys(session.body.data.admin).sort()).toEqual(["_id", "createdAt", "email", "name", "updatedAt"]);
  const lookup = jest.spyOn(Admin, "findById");
  await request(app).get("/api/admin/returns").set("Cookie", cookie.split(";")[0]).expect(200);
  expect(lookup).toHaveBeenCalledTimes(1);
  await request(app).get("/api/admin/logout").set("Cookie", cookie.split(";")[0])
    .expect("Set-Cookie", /adminToken=;/).expect(200);
  await request(app).get("/api/admin/session").set("Cookie", cookie.split(";")[0]).expect(401);
});

test.each(["login", "forgetpass", "resetpass"])("%s reaches public input validation", async path => {
  await request(app).post(`/api/admin/${path}`).send({}).expect(400);
});

test("customer return submission uses customer authentication only", async () => {
  await request(app).post("/api/users/order/return").send({}).expect(401);
  await request(app).post("/api/users/order/return").set("Cookie", `userToken=${customerToken}`).send({}).expect(400);
  await request(app).post("/api/users/order/return").set("Cookie", `adminToken=${generateAdminToken({ id: admin.id })}`).send({}).expect(401);
});

test("admin verification fails closed when customer and admin keys are misconfigured", async () => {
  const previous = config.JWT.ADMIN_SECRET;
  try {
    config.JWT.ADMIN_SECRET = config.JWT.USER_SECRET;
    await request(app).get("/api/admin/session").set("Cookie", `adminToken=${customerToken}`).expect(500);
  } finally {
    config.JWT.ADMIN_SECRET = previous;
  }
});

beforeAll(() => Promise.all([admin.id].map(require("../setup/customer"))));
