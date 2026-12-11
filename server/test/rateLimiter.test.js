const assert = require("node:assert/strict");
const { once } = require("node:events");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcrypt");
const config = require("../config/config");

config.JWT.USER_SECRET = "test-only-user-secret";
config.JWT.ADMIN_SECRET = "test-only-admin-secret";
config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";

const { createRateLimiters, mountGeneralRateLimit } = require("../middilewares/rateLimiter");
const { errorHandler, notFound } = require("../middilewares/errorHandler");
const { generateUserToken } = require("../utils/jwt");
const authRoutes = require("../routes/user/authRoutes");
const adminRoutes = require("../routes/admin/adminRoutes");
const orderRoutes = require("../routes/user/orderRoutes");
const Admin = require("../models/Admin");
const User = require("../models/User");
const Order = require("../models/Order");

const userId = "000000000000000000000001";
const email = "customer@example.com";

async function listen(t, app) {
  app.use(notFound);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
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
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) > 0);
  assert.ok(response.headers.has("ratelimit"));
  assert.ok(response.headers.has("ratelimit-policy"));
  assert.equal(response.headers.get("x-ratelimit-limit"), null);
  const body = await response.json();
  assert.equal(body.success, false);
  assert.equal(body.error.code, "RATE_LIMIT_EXCEEDED");
  assert.equal(body.error.statusCode, 429);
  assert.match(body.error.message, /try again later/i);
}

test("requests have standard headers and the memory window resets", async t => {
  const settings = { ...config.rateLimiting, general: { limit: 2, windowMs: 60_000 } };
  const { general } = createRateLimiters(settings);
  const app = express();
  app.get("/api", general, (_req, res) => res.sendStatus(204));
  const request = await listen(t, app);

  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now);
  const first = await request("/api");
  assert.equal(first.status, 204);
  assert.match(first.headers.get("ratelimit-policy"), /"api"; q=2; w=60/);
  assert.match(first.headers.get("ratelimit"), /r=1/);
  assert.equal(first.headers.get("retry-after"), null);
  assert.equal((await request("/api")).status, 204);
  await assertThrottled(await request("/api"));
  clock.mock.mockImplementation(() => now + 60_001);
  assert.equal((await request("/api")).status, 204);
});

test("untrusted peers cannot change their quota with forwarding headers", async t => {
  const { general } = createRateLimiters({ ...config.rateLimiting, general: { limit: 1, windowMs: 60_000 } });
  const app = express();
  app.set("trust proxy", ["192.0.2.10"]);
  app.get("/api", general, (req, res) => res.json({ ip: req.ip }));
  const request = await listen(t, app);

  const first = await request("/api", { headers: { "X-Forwarded-For": "203.0.113.1" } });
  assert.deepEqual(await first.json(), { ip: "127.0.0.1" });
  await assertThrottled(await request("/api", {
    headers: { "X-Forwarded-For": "203.0.113.2", Forwarded: "for=203.0.113.3" },
  }));
});

test("trusted proxies use the nearest untrusted IP and account caps span IPs", async t => {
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
  const request = await listen(t, app);

  const viaProxy = (address, supplied = "198.51.100.1") => ({
    "X-Forwarded-For": `${supplied}, ${address}, 192.0.2.10`,
  });
  const first = await post(request, "/login", { email }, viaProxy("203.0.113.1"));
  assert.deepEqual(await first.json(), { ip: "203.0.113.1" });
  assert.equal((await post(request, "/login", { email: " CUSTOMER@EXAMPLE.COM " }, viaProxy("203.0.113.2"))).status, 200);
  const blocked = await post(request, "/login", { email }, viaProxy("203.0.113.3"));
  assert.match(blocked.headers.get("ratelimit"), /"user-login-account"; r=0/);
  await assertThrottled(blocked);

  assert.equal((await post(request, "/admin/login", { email }, viaProxy("203.0.113.1"))).status, 200);
  assert.equal((await post(request, "/otp", { email }, viaProxy("203.0.113.1"))).status, 200);
  await assertThrottled(await post(request, "/otp", { email: "other@example.com" },
    viaProxy("203.0.113.1", "198.51.100.2")));
});

test("proxy setup rejects blanket trust and accepts explicit proxy addresses", () => {
  const read = raw => spawnSync(process.execPath, [
    "-e", 'process.stdout.write(JSON.stringify(require("./config/rateLimiting").trustedProxies))',
  ], {
    cwd: require("node:path").resolve(__dirname, ".."),
    env: { ...process.env, TRUST_PROXY_ADDRESSES: raw },
    encoding: "utf8",
  });
  assert.equal(read("").stdout, "false");
  assert.deepEqual(JSON.parse(read("192.0.2.10, ::1, 2001:db8::/64").stdout), [
    "192.0.2.10", "::1", "2001:db8::/64",
  ]);
  for (const unsafe of ["true", "1", "0.0.0.0/0", "::/0", "0:0:0:0:0:ffff:0:0/96"]) {
    assert.notEqual(read(unsafe).status, 0);
  }
});

test("production routes preserve login cookies and account OTP protections", async t => {
  const account = {
    _id: userId, email, name: "Test Customer", password: "unused", verified: true,
    getProfile() { return { _id: this._id, email: this.email }; },
  };
  const pendingOtp = {
    ...account, verified: false, otp: "012345", otpAttempts: 0,
    otpExpiry: new Date(Date.now() + 60_000), async save() {},
  };
  const admin = { ...account, loginAttempts: 4, lockUntil: null, async save() {} };
  t.mock.method(bcrypt, "compare", async submitted => submitted === "valid");
  t.mock.method(User, "findOne", async () => account);
  t.mock.method(User, "findByEmail", async () => pendingOtp);
  t.mock.method(Admin, "findOne", async () => admin);
  t.mock.method(Order, "findOne", async () => ({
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
  const request = await listen(t, app);

  const login = await post(request, "/api/auth/login", { email, password: "valid" });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /^userToken=.+;.*HttpOnly/);
  assert.match(login.headers.get("ratelimit-policy"), /"api".*"user-login".*"user-login-account"/);
  assert.deepEqual((await login.json()).data.user, account.getProfile());

  assert.equal((await post(request, "/api/admin/login", { email, password: "wrong" })).status, 401);
  assert.equal(admin.loginAttempts, 5);
  assert.ok(admin.lockUntil > new Date());
  const locked = await post(request, "/api/admin/login", { email, password: "valid" });
  assert.match((await locked.json()).error.message, /account locked/i);

  const wrongOtp = await post(request, "/api/auth/verify", { email, otp: "999999" });
  assert.equal(wrongOtp.status, 400);
  assert.equal(pendingOtp.otpAttempts, 1);
  const verified = await post(request, "/api/auth/verify", { email, otp: "012345" });
  assert.equal(verified.status, 200);
  assert.ok(pendingOtp.verified);
  assert.equal(pendingOtp.otpAttempts, 0);

  const codPath = "/api/users/order/cod/veirfyOtp";
  const codPayload = { orderId: userId, otp: "012345" };
  assert.equal((await post(request, codPath, codPayload)).status, 401);
  const cod = await post(request, codPath, codPayload, {
    Cookie: `userToken=${generateUserToken({ id: userId })}`,
  });
  assert.equal(cod.status, 400);
  assert.match((await cod.json()).error.message, /maximum OTP attempts exceeded/i);
  const testResponse = await request("/api/test/ping");
  assert.equal(testResponse.status, 204);
  assert.equal(testResponse.headers.get("ratelimit"), null);
});
