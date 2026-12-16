const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { CustomerConcern } = require("../../models/CustomerConcern");
const Admin = require("../../models/Admin");
const routes = require("../../routes/admin/Concerns");
const { generateAdminToken, generateUserToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const { ServiceUnavailableError } = require("../../utils/errors");
const Mail = require("../../utils/mail");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();

const app = express();
app.use(express.json(), cookieParser());
app.use("/api/admin", routes);
app.use(errorHandler);
const endpoint = id => `/api/admin/concerns/${id}/reply`;
const send = (id, data, cookie) => request(app).post(endpoint(id)).set("Cookie", cookie ?? adminCookie).send(data);
const reply = { email: "customer@example.com", subject: "Support update", message: "We have checked your delivery." };
let concern;
let adminCookie;
let otherAdminCookie;

beforeAll(async () => {
  const makeAdmin = async email => {
    const admin = await Admin.create({ name: "Support Admin", email, password: "fixture-password" });
    return `adminToken=${generateAdminToken({ id: admin.id, email: admin.email })}`;
  };
  adminCookie = await makeAdmin("admin@example.com");
  otherAdminCookie = await makeAdmin("other@example.com");
  concern = await CustomerConcern.create({
    username: "Test Shopper", email: reply.email, concernType: "Delivery Issue", message: "Could you check my order?",
  });
});

test("sends only to the stored recipient and leaves the concern lifecycle unchanged", async () => {
  const mail = jest.spyOn(Mail, "sendConcernReply").mockResolvedValue(undefined);
  const response = await send(concern.id, { ...reply, email: "CUSTOMER@example.com" }).expect(200);
  expect(response.body).toEqual({ success: true, message: "Reply accepted for sending", data: null });
  expect(mail).toHaveBeenCalledWith({ ...reply, username: "Test Shopper", concernType: "Delivery Issue" });
  expect(await CustomerConcern.findById(concern.id).lean()).toMatchObject({ status: "pending", isRead: false });
});

test("rejects unauthorized admins, invalid input, recipient substitution, and missing records before sending", async () => {
  const mail = jest.spyOn(Mail, "sendConcernReply");
  await send(concern.id, reply, "").expect(401);
  await send(concern.id, reply, `userToken=${generateUserToken({ id: concern.id })}`).expect(401);
  await send("bad-id", reply).expect(400);
  await send("507f1f77bcf86cd799439011", reply).expect(404);
  await send(concern.id, { ...reply, email: "other@example.com" }).expect(400);
  await send(concern.id, { ...reply, subject: "Support\r\nBcc: other@example.com" }).expect(400);
  await send(concern.id, { ...reply, message: "   " }).expect(400);
  expect(mail).not.toHaveBeenCalled();
});

test("returns a controlled error if the provider rejects the message", async () => {
  jest.spyOn(Mail, "sendConcernReply").mockRejectedValue(
    ServiceUnavailableError.fromProvider("SMTP", new Error("private SMTP response"))
  );
  const response = await send(concern.id, reply).expect(503);
  expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
  expect(JSON.stringify(response.body)).not.toContain("private SMTP response");
});

test("rate limits each administrator independently", async () => {
  const mail = jest.spyOn(Mail, "sendConcernReply").mockResolvedValue(undefined);
  for (let i = 0; i < 10; i++) await send(concern.id, reply, otherAdminCookie).expect(200);
  const response = await send(concern.id, reply, otherAdminCookie).expect(429);
  expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
  expect(mail).toHaveBeenCalledTimes(10);
  await send(concern.id, reply).expect(200);
});
