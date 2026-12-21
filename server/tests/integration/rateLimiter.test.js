const { httpFixture } = require("../setup/http");
const startHttp = httpFixture();
const { spawnSync } = require("node:child_process");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcrypt");
const config = require("../../config/config");

config.JWT.USER_SECRET = "test-only-user-secret";
config.JWT.ADMIN_SECRET = "test-only-admin-secret";
config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";

const { createRateLimiters, mountGeneralRateLimit } = require("../../middilewares/rateLimiter");
const { errorHandler, notFound } = require("../../middilewares/errorHandler");
const { generateUserToken } = require("../../utils/jwt");
const authRoutes = require("../../routes/user/authRoutes");
const adminRoutes = require("../../routes/admin/adminRoutes");
const orderRoutes = require("../../routes/user/orderRoutes");
const Admin = require("../../models/Admin");
const User = require("../../models/User");
const Order = require("../../models/Order");

const userId = "000000000000000000000001";
const email = "customer@example.com";

async function listen(app) {
  app.use(notFound);
  app.use(errorHandler);
  const base = await startHttp(app);
  return (path, options) => fetch(base + path, options);
}

function post(request, path, data, headers = {}) {
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(data),
  });
}

async function assertThrottled(response) {
  expect(response.status).toBe(429);
  expect(Number(response.headers.get("retry-after")) > 0).toBeTruthy();
  expect(response.headers.has("ratelimit")).toBeTruthy();
  expect(response.headers.has("ratelimit-policy")).toBeTruthy();
  expect(response.headers.get("x-ratelimit-limit")).toBe(null);
  const body = await response.json();
  expect(body.success).toBe(false);
  expect(body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  expect(body.error.statusCode).toBe(429);
  expect(body.error.message).toMatch(/try again later/i);
}

test("requests have standard headers and the memory window resets", async () => {
  const settings = { ...config.rateLimiting, general: { limit: 2, windowMs: 60_000 } };
  const { general } = createRateLimiters(settings);
  const app = express();
  app.get("/api", general, (_req, res) => res.sendStatus(204));
  const request = await listen(app);

  const now = Date.now();
  const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
  const first = await request("/api");
  expect(first.status).toBe(204);
  expect(first.headers.get("ratelimit-policy")).toMatch(/"api"; q=2; w=60/);
  expect(first.headers.get("ratelimit")).toMatch(/r=1/);
  expect(first.headers.get("retry-after")).toBe(null);
  expect((await request("/api")).status).toBe(204);
  await assertThrottled(await request("/api"));
  clock.mockImplementation(() => now + 60_001);
  expect((await request("/api")).status).toBe(204);
});

test("untrusted peers cannot change their quota with forwarding headers", async () => {
  const { general } = createRateLimiters({ ...config.rateLimiting, general: { limit: 1, windowMs: 60_000 } });
  const app = express();
  app.set("trust proxy", ["192.0.2.10"]);
  app.get("/api", general, (req, res) => res.json({ ip: req.ip }));
  const request = await listen(app);

  const first = await request("/api", { headers: { "X-Forwarded-For": "203.0.113.1" } });
  expect(await first.json()).toEqual({ ip: "127.0.0.1" });
  await assertThrottled(await request("/api", {
    headers: { "X-Forwarded-For": "203.0.113.2", Forwarded: "for=203.0.113.3" },
  }));
});

test("trusted proxies use the nearest untrusted IP and account caps span IPs", async () => {
  const { userLogin, adminLogin, resendOtp } = createRateLimiters({
    ...config.rateLimiting,
    userLogin: { limit: 2, windowMs: 60_000 },
    adminLogin: { limit: 1, windowMs: 60_000 },
    otpGeneration: { limit: 1, windowMs: 60_000 },
  });
  const app = express();
  app.set("trust proxy", ["127.0.0.1", "192.0.2.10"]);
  app.use(express.json());
  const success = (req, res) => res.json({ ip: req.ip });
  app.post("/login", userLogin, success);
  app.post("/admin/login", adminLogin, success);
  app.post("/otp", resendOtp, success);
  const request = await listen(app);

  const viaProxy = (address, supplied = "198.51.100.1") => ({
    "X-Forwarded-For": `${supplied}, ${address}, 192.0.2.10`,
  });
  const first = await post(request, "/login", { email }, viaProxy("203.0.113.1"));
  expect(await first.json()).toEqual({ ip: "203.0.113.1" });
  expect((await post(request, "/login", { email: " CUSTOMER@EXAMPLE.COM " }, viaProxy("203.0.113.2"))).status).toBe(200);
  const blocked = await post(request, "/login", { email }, viaProxy("203.0.113.3"));
  expect(blocked.headers.get("ratelimit")).toMatch(/"user-login-account"; r=0/);
  await assertThrottled(blocked);

  expect((await post(request, "/admin/login", { email }, viaProxy("203.0.113.1"))).status).toBe(200);
  expect((await post(request, "/otp", { email }, viaProxy("203.0.113.1"))).status).toBe(200);
  await assertThrottled(await post(request, "/otp", { email: "other@example.com" },
    viaProxy("203.0.113.1", "198.51.100.2")));
});

test("proxy setup rejects blanket trust and accepts explicit proxy addresses", () => {
  const read = raw => spawnSync(process.execPath, [
    "-e", 'process.stdout.write(JSON.stringify(require("./config/rateLimiting").trustedProxies))',
  ], {
    cwd: require("node:path").resolve(__dirname, "../.."),
    env: { ...process.env, TRUST_PROXY_ADDRESSES: raw },
    encoding: "utf8",
  });
  expect(read("").stdout).toBe("false");
  expect(JSON.parse(read("192.0.2.10, ::1, 2001:db8::/64").stdout)).toEqual([
    "192.0.2.10", "::1", "2001:db8::/64",
  ]);
  for (const unsafe of ["true", "1", "0.0.0.0/0", "::/0", "0:0:0:0:0:ffff:0:0/96"]) {
    expect(read(unsafe).status).not.toBe(0);
  }
});

test("production routes preserve login cookies and account OTP protections", async () => {
  const account = {
    _id: userId, email, name: "Test Customer", password: "unused", verified: true,
    getProfile() { return { _id: this._id, email: this.email }; },
  };
  const customer = await User.create({ ...account, password: "FixtureOnly123!" });
  const admin = { ...account, loginAttempts: 4, lockUntil: null, async save() {} };
  jest.spyOn(bcrypt, "compare").mockImplementation(async submitted => submitted === "valid");
  jest.spyOn(Admin, "findOne").mockImplementation(async () => admin);
  jest.spyOn(Order, "findOne").mockImplementation(async () => ({
    paymentStatus: "pending", otp: "012345", otpAttempts: 5, otpExpiry: new Date(Date.now() + 60_000),
  }));

  const app = express();
  mountGeneralRateLimit(app);
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", authRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/users", orderRoutes);
  app.get("/api/test/ping", (_req, res) => res.sendStatus(204));
  const request = await listen(app);

  const login = await post(request, "/api/auth/login", { email, password: "valid" });
  expect(login.status).toBe(200);
  expect(login.headers.get("set-cookie")).toMatch(/^userToken=.+;.*HttpOnly/);
  expect(login.headers.get("ratelimit-policy")).toMatch(/"api".*"user-login".*"user-login-account"/);
  expect((await login.json()).data.user).toEqual(JSON.parse(JSON.stringify(customer.getProfile())));

  expect((await post(request, "/api/admin/login", { email, password: "wrong" })).status).toBe(401);
  expect(admin.loginAttempts).toBe(5);
  expect(admin.lockUntil > new Date()).toBeTruthy();
  const locked = await post(request, "/api/admin/login", { email, password: "valid" });
  expect((await locked.json()).error.message).toMatch(/account locked/i);

  await User.updateOne({ email }, { verified: false, otp: require("../../utils/mail").otpHash("register:" + email, "012345"),
    otpExpiry: new Date(Date.now() + 60000) });
  const wrongOtp = await post(request, "/api/auth/verify", { email, otp: "999999" });
  expect(wrongOtp.status).toBe(400);
  expect((await User.findOne({ email }, "+otpAttempts")).otpAttempts).toBe(1);
  const verified = await post(request, "/api/auth/verify", { email, otp: "012345" });
  expect(verified.status).toBe(200);
  expect((await User.findOne({ email }, "+otpAttempts")).verified).toBeTruthy();
  expect((await User.findOne({ email }, "+otpAttempts")).otpAttempts).toBe(0);

  const codPath = "/api/users/order/cod/veirfyOtp";
  const codPayload = { orderId: userId, otp: "012345" };
  expect((await post(request, codPath, codPayload)).status).toBe(401);
  const cod = await post(request, codPath, codPayload, {
    Cookie: `userToken=${generateUserToken({ id: userId })}`,
  });
  expect(cod.status).toBe(400);
  expect((await cod.json()).error.message).toMatch(/maximum OTP attempts exceeded/i);
  const testResponse = await request("/api/test/ping");
  expect(testResponse.status).toBe(204);
  expect(testResponse.headers.get("ratelimit")).toBe(null);
});

test("general API quota covers contact and each production router", async () => {
  const app = express();
  mountGeneralRateLimit(app);
  const request = await listen(app);
  for (const prefix of ["contact", "admin/products", "profile", "users/products", "auth"]) {
    const response = await request("/api/" + prefix);
    expect(response.headers.get("ratelimit-policy")).toContain('"api"');
  }
});

require("../setup/mongo").mongoFixture();
