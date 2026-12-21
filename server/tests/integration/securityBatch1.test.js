const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { randomBytes } = require("node:crypto");
const nodemailer = require("nodemailer");
const { mongoFixture } = require("../setup/mongo");
const config = require("../../config/config");
const logger = require("../../utils/logger");
const Return = require("../../models/Return");
const { runSeeders } = require("../../utils/seeder");
const Admin = require("../../models/Admin");
const User = require("../../models/User");
const Order = require("../../models/Order");
const Address = require("../../models/Address");
const Payment = require("../../services/Paymentservice");
const { generateAdminToken, generateUserToken } = require("../../utils/jwt");
const { errorHandler, notFound } = require("../../middilewares/errorHandler");
const passport = require("../../config/passport");
const setupRoutes = require("../../routes");

mongoFixture();
const app = express();
app.use(express.json(), cookieParser(), passport.initialize());
setupRoutes(app);
app.use(notFound, errorHandler);
const secret = () => randomBytes(16).toString("hex") + "Aa1!";
const password = secret();
const email = "seed@example.com";
const original = { ...config.Nodemailer };
const originalEnv = process.env.NODE_ENV;
let logs;

beforeEach(() => {
  logs = [];
  for (const level of ["info", "warn", "error", "debug"]) {
    jest.spyOn(logger, level).mockImplementation((...args) => logs.push(args));
  }
  jest.spyOn(console, "log").mockImplementation((...args) => logs.push(args));
  Object.assign(config.admin, { enabled: false, email, password });
  Object.assign(config.Nodemailer, { EMAIL_host: "smtp.example.com", EMAIL_user: email, EMAIL_password: secret() });
  config.FRONTEND_URL = "https://shop.example.com";
  config.ADMIN_URL = "https://admin.example.com";
});
afterEach(() => {
  process.env.NODE_ENV = originalEnv;
  Object.assign(config.Nodemailer, original);
  expect(JSON.stringify(logs).includes(password)).toBe(false);
});

function safe(value) {
  expect(JSON.stringify(value)).not.toMatch(/"(password|otp\w*|tokenVersion|pendingEmail|googleReauth|resetToken\w*|googleId|nexusCancellationEpoch|loginAttempts|lockUntil|token)":/i);
}

test.each([undefined, "false", "1", "true"])("admin seed flag %s is explicit", flag => {
  if (flag === undefined) delete process.env.ENABLE_ADMIN_SEED;
  else process.env.ENABLE_ADMIN_SEED = flag;
  try {
    jest.isolateModules(() => {
      expect(require("../../config/config").admin.enabled).toBe(flag === "true");
    });
  } finally {
    delete process.env.ENABLE_ADMIN_SEED;
  }
});

test("disabled startup skips admin and production samples, development retains sample users", async () => {
  process.env.NODE_ENV = "production";
  await runSeeders();
  expect(await Admin.countDocuments()).toBe(0);
  expect(await User.countDocuments()).toBe(0);
  process.env.NODE_ENV = "development";
  await runSeeders();
  expect(await User.countDocuments()).toBeGreaterThan(0);
  expect(await Admin.countDocuments()).toBe(0);
});

test.each([{ email: undefined }, { email: "invalid" }, { password: undefined }, { password: "weak" }])(
  "invalid seed configuration fails startup without provisioning %#", async patch => {
    Object.assign(config.admin, { enabled: true, ...patch });
    await expect(runSeeders()).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(await Admin.exists({ email })).toBeNull();
  }
);

test("concurrent startup creates one hashed admin and repeat startup never rotates credentials", async () => {
  config.admin.enabled = true;
  process.env.NODE_ENV = "production";
  await Promise.all([runSeeders(), runSeeders()]);
  config.admin.password = secret();
  await runSeeders();
  expect(await Admin.countDocuments({ email })).toBe(1);
  const admin = await Admin.findOne({ email }).select("+password");
  expect(await admin.comparePassword(password)).toBe(true);
  safe(admin);
  safe(await Admin.findById(admin.id).lean());
  expect(JSON.stringify(logs).includes(email)).toBe(false);
  expect(JSON.stringify(logs).includes(admin.password)).toBe(false);
});

test("user list, profile, nested order and payment reads omit authentication fields", async () => {
  const user = await User.create({ verified: true, name: "Private Buyer", email: "private@example.com", password,
    otp: "102938", otpExpiry: new Date(), resetToken: secret(), resetTokenExpiry: new Date(),
    googleId: secret(), nexusCancellationEpoch: secret() });
  const admin = await Admin.create({ name: "Manager", email: "manager@example.com", password });
  const adminCookie = "adminToken=" + generateAdminToken({ id: admin.id });
  const userCookie = "userToken=" + generateUserToken({ id: user.id });
  const order = await Order.create({ user: user.id, address: new Address()._id, items: [],
    subtotal: 100, totalAmount: 100, paymentMethod: "cod", paymentStatus: "cod",
    orderStatus: "confirmed", otp: "123456", otpExpiry: new Date() });
  safe(user);
  safe(order);
  safe(await User.findById(user.id).lean());
  safe(await Order.findById(order.id).lean());
  const list = await request(app).get("/api/admin/users/view?search=private").set("Cookie", adminCookie).expect(200);
  expect(list.body.data.data.users[0]).toMatchObject({ name: user.name, email: user.email });
  safe(list.body);
  const profile = await request(app).get("/api/auth/user").set("Cookie", userCookie).expect(200);
  expect(profile.body.data.user.googleLinked).toBe(true);
  safe(profile.body);
  const orders = await request(app).get("/api/admin/orders").set("Cookie", adminCookie).expect(200);
  expect(orders.body.data.orders[0].user).toEqual({ _id: user.id, name: user.name, email: user.email });
  safe(orders.body);
  safe((await request(app).get("/api/users/order").set("Cookie", userCookie).expect(200)).body);
  safe(await Payment.getPaymentStatus(user.id, order.id));
  safe(await Order.getCart({ _id: order.id }));
  await Return.create({ order: order.id, user: user.id, reason: "other" });
  const returns = await request(app).get("/api/admin/returns").set("Cookie", adminCookie).expect(200);
  expect(returns.body.data[0].order._id).toBe(order.id);
  safe(returns.body);
  safe((await request(app).get("/api/users/order/return").set("Cookie", userCookie).expect(200)).body);
});

test("Google sign-in and repeat sign-in return the same safe customer profile", async () => {
  const profile = { id: secret(), displayName: "Google Buyer", emails: [{ verified: true, value: "oauth@example.com" }] };
  const verify = () => new Promise((resolve, reject) => passport._strategy("google")._verify(
    { oauthIntent: { purpose: "signup" } }, "", "", profile, (error, user) => error ? reject(error) : resolve(user)));
  const first = await verify();
  const second = await verify();
  expect(second.id).toBe(first.id);
  safe(first);
  safe(second);
  const response = await request(app).get("/api/auth/user")
    .set("Cookie", "userToken=" + generateUserToken({ id: second.id })).expect(200);
  expect(response.body.data.user.googleLinked).toBe(true);
  safe(response.body);
});

test("missing SMTP rejects registration, accepted resend verifies and logs in without exposing codes", async () => {
  const buyer = { name: "New Buyer", email: "signup@example.com", password };
  const sendMail = jest.fn().mockResolvedValue({ accepted: [buyer.email] });
  jest.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail });
  config.Nodemailer.EMAIL_host = "";
  await request(app).post("/api/auth/register").send(buyer).expect(503);
  expect(await User.exists({ email: buyer.email })).toBeNull();
  expect(sendMail).not.toHaveBeenCalled();
  config.Nodemailer.EMAIL_host = "smtp.example.com";
  safe((await request(app).post("/api/auth/register").send(buyer).expect(201)).body);
  const identity = { email: buyer.email };
  await request(app).post("/api/auth/resendOtp").send(identity).expect(200);
  const { otp: digest } = await User.findOne(identity).select("+otp");
  expect(sendMail).toHaveBeenCalledTimes(2);
  const otp = sendMail.mock.calls[1][0].text.match(/Your OTP is: (\d{6})/)[1];
  expect(require("../../utils/mail").otpHash("register:" + buyer.email, otp) === digest).toBe(true);
  safe((await request(app).post("/api/auth/verify").send({ ...identity, otp }).expect(200)).body);
  safe((await request(app).post("/api/auth/login").send({ ...identity, password }).expect(200)).body);
  expect(JSON.stringify(logs).includes(otp)).toBe(false);
});

test.each(["admin", "customer"])("%s recovery preserves prior state on SMTP failure and accepts a delivered reset once", async role => {
  const admin = role === "admin";
  const Model = admin ? Admin : User;
  const paths = admin ? ["/admin/forgetpass", "/admin/resetpass", "/admin/login"]
    : ["/auth/forgetpassword", "/auth/resetpassword", "/auth/login"];
  const identity = { email: role + "@example.com" };
  const prior = secret();
  const account = await Model.create({ ...identity, ...(!admin && { verified: true }), password, name: "Reset Fixture", resetToken: prior });
  const sendMail = jest.fn().mockRejectedValueOnce(new Error(prior)).mockResolvedValue({ accepted: [identity.email] });
  jest.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail });
  const post = (path, data) => request(app).post("/api" + path).send(data);
  const failure = await post(paths[0], identity).expect(503);
  expect(JSON.stringify(failure.body).includes(prior)).toBe(false);
  expect((await Model.findById(account.id).select("+resetToken")).resetToken === prior).toBe(true);
  await post(paths[0], identity).expect(200);
  const { resetToken } = await Model.findById(account.id).select("+resetToken");
  expect(sendMail.mock.calls[1][0].text.includes(resetToken)).toBe(true);
  const reset = { token: resetToken, password: secret() };
  await post(paths[1], reset).expect(200);
  await post(paths[1], reset).expect(404);
  safe((await post(paths[2], { ...identity, password: reset.password }).expect(200)).body);
  for (const value of [prior, resetToken, reset.password, "?token="]) {
    expect(JSON.stringify(logs).includes(value)).toBe(false);
  }
});

test("rejected resend and COD mail preserve existing challenges and attempts", async () => {
  const user = await User.create({ name: "Retry Buyer", email: "retry@example.com", otp: "234567" });
  const items = [{ product: new Address()._id, quantity: 1, price: 100, finalAmount: 100 }];
  const order = await Order.create({ user: user.id, address: new Address()._id, items,
    subtotal: 100, totalAmount: 100, otp: "345678", otpAttempts: 2 });
  await require("../../models/StockReservation").create({ user: user.id, orderId: order.id, items,
    totalAmount: 100, expiresAt: new Date(Date.now() + 60000) });
  const sendMail = jest.fn().mockResolvedValue({ accepted: [] });
  jest.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail });
  await request(app).post("/api/auth/resendOtp").send({ email: user.email }).expect(503);
  await expect(Payment.SendCodOtp(user.id, order.id)).rejects.toMatchObject({ statusCode: 503 });
  expect((await User.findById(user.id).select("+otp")).otp).toBe(user.otp);
  const saved = await Order.findById(order.id).select("+otp +otpAttempts");
  expect(saved.otp).toBe(order.otp);
  expect(saved.otpAttempts).toBe(2);
  expect(saved.paymentStatus).toBe("pending");
  expect(sendMail).toHaveBeenCalledTimes(2);
  sendMail.mockResolvedValue({ accepted: [user.email] });
  await Payment.SendCodOtp(user.id, order.id);
  const delivered = await Order.findById(order.id).select("+otp +otpAttempts");
  expect(delivered.otpAttempts).toBe(0);
  const code = sendMail.mock.calls[2][0].text.match(/below:\s*(\d{6})/)[1];
  expect(require("../../utils/mail").otpHash("cod:" + order.id, code) === delivered.otp).toBe(true);
  expect(JSON.stringify(logs).includes(code)).toBe(false);
  expect(JSON.stringify(logs).includes(delivered.otp)).toBe(false);
});
