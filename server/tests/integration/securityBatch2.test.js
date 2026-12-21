const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomBytes } = require("node:crypto");
const { mongoFixture } = require("../setup/mongo");
const User = require("../../models/User");
const Admin = require("../../models/Admin");
const Order = require("../../models/Order");
const Mail = require("../../utils/mail");
const Auth = require("../../services/Authservice");
const AdminUsers = require("../../services/AdminUserService");
const config = require("../../config/config");
const passport = require("../../config/passport");
const { generateUserToken, verifyUserToken, generateAdminToken, verifyAdminToken } = require("../../utils/jwt");
const { notFound, errorHandler } = require("../../middilewares/errorHandler");

mongoFixture({ replicaSet: true });
const app = express();
app.use(express.json(), cookieParser(), passport.initialize());
require("../../routes")(app);
app.use(notFound, errorHandler);

const random = () => randomBytes(12).toString("hex");
const email = () => random() + "@example.com";
const password = random() + "Aa1!";
const customer = fields => User.create({ name: "Test Buyer", verified: true, email: email(), ...fields });
const token = user => generateUserToken({ id: user.id, tokenVersion: user.tokenVersion ?? 0 });
const cookie = value => "userToken=" + value;
const read = value => request(app).get("/api/auth/user").set("Cookie", cookie(value));
const submit = (path, value, data) => request(app).post("/api/auth/" + path).set("Cookie", cookie(value)).send(data);
const profile = user => ({ id: random(), displayName: "Test Buyer", emails: [{ value: user.email, verified: true }] });
const google = (data, purpose = "login", sessionClaims) => new Promise((resolve, reject) =>
  passport._strategy("google")._verify({ oauthIntent: { purpose }, sessionClaims }, "", "", data,
    (err, user) => err ? reject(err) : resolve(user)));
const parallel = (count, run) => Promise.allSettled(Array.from({ length: count }, run));
const successes = results => results.filter(result => result.status === "fulfilled").length;

test("legacy records, versionless tokens, blocked, unblocked and deleted customers without Redis", async () => {
  const user = await customer();
  const admin = await Admin.create({ name: "Test Manager", email: email(), password });
  await User.updateOne({ _id: user.id }, { $unset: { tokenVersion: 1 } });
  const original = token(user);
  await read(original).expect(200);
  await read(jwt.sign({ id: user.id, role: "customer" }, config.JWT.USER_SECRET, { expiresIn: 60 })).expect(401);
  const adminToken = generateAdminToken({ id: admin.id });
  const claims = verifyAdminToken(adminToken);
  expect(claims.exp - claims.iat).toBe(config.JWT.ADMIN_TTL);
  await read(adminToken).expect(401);
  await AdminUsers.blockUser(admin.id, user.id);
  await read(original).expect(401);
  await AdminUsers.unblockUser(admin.id, user.id);
  await read(original).expect(401);
  const fresh = token(await User.findById(user.id, "+tokenVersion"));
  await read(fresh).expect(200);
  await User.deleteOne({ _id: user.id });
  await read(fresh).expect(401);
});

test("password change and reset each revoke prior sessions including nonzero versions", async () => {
  const user = await customer({ password });
  const old = token(user);
  const newpassword = random() + "Aa1!";
  await Auth.changePassword({ currentpassword: password, newpassword }, user.id);
  await read(old).expect(401);
  const login = await Auth.login({ email: user.email, password: newpassword });
  await read(login.token).expect(200);
  const resetToken = random();
  await User.updateOne({ _id: user.id }, { resetToken, resetTokenExpiry: new Date(Date.now() + 60000) });
  await Auth.resetPassword({ token: resetToken, password });
  await read(login.token).expect(401);
  const fresh = await Auth.login({ email: user.email, password });
  expect(verifyUserToken(fresh.token).tokenVersion).toBe(2);
});

test("reset does not verify email or authorize access", async () => {
  const resetToken = random();
  const user = await customer({ verified: false, resetToken, resetTokenExpiry: new Date(Date.now() + 60000) });
  await Auth.resetPassword({ token: resetToken, password });
  const res = await request(app).post("/api/auth/login").send({ email: user.email, password }).expect(403);
  expect(res.headers["set-cookie"]).toBeUndefined();
  await read(token(await User.findById(user.id, "+tokenVersion"))).expect(401);
});

test("generic updates cannot change email and verification requires password, current session and one use", async () => {
  const user = await customer({ password });
  const current = token(user);
  const target = email();
  const mail = jest.spyOn(Mail, "sendEmailChange").mockResolvedValue(true);
  await submit("editProfile", current, { name: "New Name", email: target }).expect(400);
  await submit("editProfile", current, { name: "New Name" }).expect(200);
  await submit("email/request", current, { email: target, currentpassword: random() }).expect(403);
  expect(mail).not.toHaveBeenCalled();
  await submit("email/request", current, { email: target, currentpassword: password }).expect(200);
  const otp = mail.mock.calls[0][1];
  const stored = await User.findById(user.id, "+pendingEmail");
  expect(stored.email).toBe(user.email);
  expect(stored.pendingEmail.hash === otp).toBe(false);
  const data = { email: target, otp };
  await submit("email/verify", token(user), data).expect(400);
  await submit("email/verify", current, data).expect(200);
  await submit("email/verify", current, data).expect(401);
  expect(mail.mock.calls[1]).toEqual([user.email]);
  expect((await User.findById(user.id)).email).toBe(target);
});

test("concurrent email changes authorize just one pending challenge, enforce expiration and duplicate conflicts", async () => {
  const user = await customer({ password });
  const claims = verifyUserToken(token(user));
  const mail = jest.spyOn(Mail, "sendEmailChange").mockResolvedValue(true);
  const change = address => Auth.requestEmailChange(claims, { email: address, currentpassword: password });
  const target = email();
  const results = await parallel(2, () => change(target));
  expect(successes(results)).toBe(1);
  const pending = async () => (await User.findById(user.id, "+pendingEmail")).pendingEmail;
  const first = await pending();
  const code = mail.mock.calls.find(([, otp]) => Mail.otpHash("email:" + user.id + ":" + target, otp) === first.hash)[1];
  const next = email();
  await change(next);
  await expect(Auth.verifyEmailChange(claims, { email: target, otp: code })).rejects.toThrow();
  const data = { email: next, otp: mail.mock.calls.at(-1)[1] };
  await customer({ email: next });
  await expect(Auth.verifyEmailChange(claims, data)).rejects.toThrow(/unavailable/);
  await User.updateOne({ _id: user.id }, { "pendingEmail.expiresAt": new Date(0) });
  await expect(Auth.verifyEmailChange(claims, data)).rejects.toThrow(/expired/);
  expect((await User.findById(user.id)).email).toBe(user.email);
});

test("Google-only reauthentication is bound to the linked identity and session, with capped email attempts", async () => {
  const user = await customer({ googleId: random() });
  const claims = verifyUserToken(token(user));
  const mail = jest.spyOn(Mail, "sendEmailChange").mockResolvedValue(true);
  const target = email();
  const change = session => Auth.requestEmailChange(session, { email: target });
  await expect(change(claims)).rejects.toThrow(/Google/);
  expect(await google(profile(user), "reauth", claims)).toBe(false);
  expect(await google({ ...profile(user), id: user.googleId }, "reauth", claims)).toBe(true);
  await expect(change(verifyUserToken(token(user)))).rejects.toThrow(/Google/);
  await change(claims);
  await expect(change(claims)).rejects.toThrow(/Google/);
  const verify = otp => Auth.verifyEmailChange(claims, { email: target, otp });
  await parallel(12, () => verify("000000"));
  expect((await User.findById(user.id, "+pendingEmail")).pendingEmail.attempts).toBe(config.otp.attempts);
  await expect(verify(mail.mock.calls[0][1])).rejects.toThrow();
});

test("Google profile checks, signup, linked login, block and deletion", async () => {
  const data = profile({ email: email() });
  for (const invalid of [null, {}, { ...data, emails: [] },
    { ...data, emails: [{ value: data.emails[0].value, verified: "false" }] }]) {
    expect(await google(invalid, "signup")).toBe(false);
  }
  const user = await google(data, "signup");
  expect((await google(data)).id).toBe(user.id);
  await User.updateOne({ _id: user.id }, { banned: true });
  for (const purpose of ["login", "signup", "link", "reauth"])
    expect(await google(data, purpose, verifyUserToken(token(user)))).toBe(false);
  await User.deleteOne({ _id: user.id });
  expect(await google(data)).toBe(false);
});

test("Google linking needs password, verified matching email and an unused identity", async () => {
  const user = await customer({ password });
  const current = token(user);
  const claims = verifyUserToken(current);
  const data = profile(user);
  expect(await google(data, "signup")).toBe(false);
  expect(await google(data)).toBe(false);
  const link = currentpassword => submit("google/link", current, { currentpassword });
  expect((await link(random())).headers.location).toMatch(/error=/);
  expect((await link(password)).headers.location).toMatch(/accounts.google.com/);
  const other = await customer({ googleId: random() });
  expect(await google({ ...data, id: other.googleId }, "link", claims)).toBe(false);
  expect(await google(profile(other), "link", claims)).toBe(false);
  expect(await google(data, "link", claims)).toBe(true);
  expect((await google(data)).id).toBe(user.id);
  expect(await google(profile(user), "link", claims)).toBe(false);
});

test("OAuth state requires browser binding, expires after consumption and uses configured callback", async () => {
  const start = await request(app).get("/api/auth/google").expect(302);
  const params = new URL(start.headers.location).searchParams;
  expect(params.get("redirect_uri")).toBe(config.google.callbackURL);
  const binding = start.headers["set-cookie"][0].split(";")[0];
  const exchange = jest.spyOn(passport._strategy("google")._oauth2, "getOAuthAccessToken")
    .mockImplementation((_code, _options, done) => done(new Error("Provider unavailable")));
  const callback = state => request(app).get("/api/auth/google/callback").query({ code: random(), state });
  await callback(random()).set("Cookie", binding).expect(302);
  await callback(params.get("state")).expect(302);
  expect(exchange).not.toHaveBeenCalled();
  await callback(params.get("state")).set("Cookie", binding).expect(302);
  await callback(params.get("state")).set("Cookie", binding).expect(302);
  expect(exchange).toHaveBeenCalledTimes(1);
});

test("registration codes are hashed, single-use, expire and preserve failed attempts across resends", async () => {
  const mail = jest.spyOn(Mail, "sendOTP").mockResolvedValue(true);
  const user = await customer({ verified: false, otp: Mail.generateOTP() });
  const verify = code => Auth.verifyOTP(user.email, code);
  const readOtp = () => User.findById(user.id, "+otp +otpAttempts");
  await expect(verify(user.otp)).rejects.toThrow();
  await Auth.resendOtp(user.email);
  const first = mail.mock.calls[0][1];
  expect(/^\d{6}$/.test(first)).toBe(true);
  expect((await readOtp()).otp === Mail.otpHash("register:" + user.email, first)).toBe(true);
  await expect(verify("000000")).rejects.toThrow();
  await Auth.resendOtp(user.email);
  await expect(verify(first)).rejects.toThrow();
  expect((await readOtp()).otpAttempts).toBe(2);
  await parallel(12, () => verify("000000"));
  expect((await readOtp()).otpAttempts).toBe(config.otp.attempts);
  await expect(Auth.resendOtp(user.email)).rejects.toThrow();
  await expect(verify(mail.mock.calls[1][1])).rejects.toThrow();
  await User.updateOne({ _id: user.id }, { otpExpiry: new Date(0) });
  await Auth.resendOtp(user.email);
  const code = mail.mock.calls[2][1];
  await User.updateOne({ _id: user.id }, { otpExpiry: new Date(0) });
  await expect(verify(code)).rejects.toThrow();
  await Auth.resendOtp(user.email);
  const consume = () => verify(mail.mock.calls[3][1]);
  expect(successes(await parallel(8, consume))).toBe(1);
  await expect(consume()).rejects.toThrow();
});

test("return creation checks ownership in the customer namespace independently of admin routes", async () => {
  const owner = await customer();
  const other = await customer();
  const order = await Order.create({ user: owner.id, address: other.id, items: [], subtotal: 100,
    totalAmount: 100, paymentMethod: "cod", paymentStatus: "cod", orderStatus: "delivered",
    trackingDates: { delivered: new Date() } });
  const create = (user, path = "/api/users/order/return") => request(app).post(path)
    .set("Cookie", cookie(token(user))).send({ orderId: order.id, reasonForreturning: "damaged" });
  await create(other).expect(404);
  await create(owner, "/api/admin/return").expect(404);
  await create(owner).expect(201);
  await request(app).get("/api/admin/returns").set("Cookie", cookie(token(owner))).expect(401);
});

test("Google callback issues a versioned cookie and rejects a different session during linking", async () => {
  const user = await customer({ googleId: random(), tokenVersion: 3 });
  const strategy = passport._strategy("google");
  const exchange = jest.spyOn(strategy._oauth2, "getOAuthAccessToken")
    .mockImplementation((_code, _opts, done) => done(null, random(), random(), {}));
  jest.spyOn(strategy, "userProfile").mockImplementation((_access, done) =>
    done(null, { ...profile(user), id: user.googleId }));
  const callback = (start, extra = "") => request(app).get("/api/auth/google/callback")
    .query({ state: new URL(start.headers.location).searchParams.get("state"), code: random() })
    .set("Cookie", start.headers["set-cookie"][0].split(";")[0] + extra);
  const login = await request(app).get("/api/auth/google").expect(302);
  const result = await callback(login).expect(302);
  const session = result.headers["set-cookie"].find(value => value.startsWith("userToken="));
  expect(Boolean(session?.includes("HttpOnly"))).toBe(true);
  await request(app).get("/api/auth/user").set("Cookie", session.split(";")[0]).expect(200);
  const local = await customer({ password });
  const start = await submit("google/link", token(local), { currentpassword: password }).expect(302);
  await callback(start, "; " + cookie(token(local))).expect(302);
  expect(exchange).toHaveBeenCalledTimes(1);
});

test("administrator reset invalidates previous sessions and permits a fresh login", async () => {
  const resetToken = random();
  const admin = await Admin.create({ name: "Manager", email: email(), password, resetToken,
    resetTokenExpiry: new Date(Date.now() + 60000) });
  const session = value => request(app).get("/api/admin/session").set("Cookie", "adminToken=" + value);
  const original = generateAdminToken({ id: admin.id });
  await session(original).expect(200);
  const service = require("../../services/Adminservice");
  const next = random() + "Aa1!";
  await service.passwordReset({ token: resetToken, password: next });
  await session(original).expect(401);
  const login = await service.login({ email: admin.email, password: next });
  await session(login.token).expect(200);
});

test("production callback requires HTTPS and accepts the configured host", () => {
  const saved = { ...process.env };
  try {
    process.env.NODE_ENV = "production";
    process.env.OTP_SECRET = random() + random();
    process.env.GOOGLE_CALLBACK_URL = "http://localhost/api/auth/google/callback";
    jest.isolateModules(() => expect(() => require("../../config/config")).toThrow(/GOOGLE_CALLBACK_URL/));
    process.env.GOOGLE_CALLBACK_URL = "https://accounts.example.com/api/auth/google/callback";
    jest.isolateModules(() => expect(require("../../config/config").google.callbackURL).toBe(process.env.GOOGLE_CALLBACK_URL));
  } finally {
    for (const key of ["NODE_ENV", "OTP_SECRET", "GOOGLE_CALLBACK_URL"]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

test("customer endpoints enforce their own authentication and data ownership", async () => {
  const owner = await customer();
  const other = await customer();
  const conversation = await require("../../services/conversationService").createConversation(owner.id);
  const address = await require("../../models/Address").create({ user: owner.id, fullName: "Test Buyer",
    address: "Fixture Street", country: "India", state: "Kerala", city: "Kochi", zipCode: "682001", phone: "9876543210" });
  const get = path => request(app).get("/api/" + path);
  for (const path of ["profile/address", "users/cart", "users/wallet", "users/wishlist",
    "users/order", "users/order/return", "users/conversations", "users/products/reviews/eligibility/" + owner.id]) {
    await get(path).expect(401);
  }
  const readOther = path => get(path).set("Cookie", cookie(token(other)));
  await readOther("users/conversations/" + conversation.id).expect(404);
  const addresses = await readOther("profile/address").expect(200);
  expect(JSON.stringify(addresses.body)).not.toContain(address.id);
  const wallet = await readOther("users/wallet").expect(200);
  expect(wallet.body.data.user._id).toBe(other.id);
  await get("test").expect(404);
});
