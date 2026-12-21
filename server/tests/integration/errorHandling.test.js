const { httpFixture } = require("../setup/http");
const startHttp = httpFixture();
const express = require("express");
const Joi = require("joi");
const mongoose = require("mongoose");
const multer = require("multer");
const jwt = require("jsonwebtoken");
const cloudinary = require("cloudinary").v2;
const config = require("../../config/config");

config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";

const { errorHandler, notFound } = require("../../middilewares/errorHandler");
const BaseController = require("../../controllers/baseController");
const {
  ErrorUtils, AuthorizationError, ConflictError, RateLimitError, ServiceUnavailableError,
} = require("../../utils/errors");
const { uploadFile } = require("../../config/cloudinary");
const PaymentService = require("../../services/Paymentservice");
const Order = require("../../models/Order");
const razorpay = require("../../config/razorpay");

const secret = "never-display-this-value";

test("normalizes database, authentication and upload errors safely", () => {
  const mongooseError = new mongoose.Error.ValidationError();
  mongooseError.addError("password", new mongoose.Error.ValidatorError({
    path: "password",
    value: secret,
    message: secret,
  }));
  const cases = [
    [Joi.object({ count: Joi.number().required() }).validate({}).error, 400, "VALIDATION_ERROR"],
    [mongooseError, 400, "VALIDATION_ERROR"],
    [new mongoose.Error.CastError("ObjectId", secret, "_id"), 400, "VALIDATION_ERROR"],
    [{ code: 11000, keyValue: { email: secret } }, 409, "CONFLICT"],
    [{ code: 11000 }, 409, "CONFLICT"],
    [new jwt.JsonWebTokenError(secret), 401, "AUTHENTICATION_ERROR"],
    [new jwt.TokenExpiredError(secret, new Date()), 401, "AUTHENTICATION_ERROR"],
    [new AuthorizationError(), 403, "AUTHORIZATION_ERROR"],
    [new ConflictError("Order was already cancelled"), 409, "CONFLICT"],
    [new RateLimitError(), 429, "RATE_LIMIT_EXCEEDED"],
    [new multer.MulterError("LIMIT_FILE_SIZE", "images"), 413, "PAYLOAD_TOO_LARGE"],
    [new multer.MulterError("LIMIT_UNEXPECTED_FILE", "images"), 400, "VALIDATION_ERROR"],
    [ServiceUnavailableError.fromProvider("Groq", new Error(secret)), 503, "SERVICE_UNAVAILABLE"],
    [new Error(secret), 500, "INTERNAL_ERROR"],
  ];
  for (const [error, statusCode, code] of cases) {
    const response = ErrorUtils.formatError(error);
    expect(response.success).toBe(false);
    expect(response.error.statusCode).toBe(statusCode);
    expect(response.error.code).toBe(code);
    expect(JSON.stringify(response).includes(secret)).toBeFalsy();
    expect(("stack" in response.error)).toBeFalsy();
  }
  expect(ErrorUtils.getMessage(new ConflictError("Order was already cancelled"))).toBe("Order was already cancelled");
});

test("central logging omits input values and provider payloads", () => {
  const logged = [];
  const logger = { warn: (...args) => logged.push(args), error: (...args) => logged.push(args) };
  ErrorUtils.logError(Object.assign(new SyntaxError(secret), {
    type: "entity.parse.failed", body: secret,
  }), logger);
  ErrorUtils.logError(ServiceUnavailableError.fromProvider("Razorpay", {
    error: { description: secret }, statusCode: 401,
  }), logger);
  expect(JSON.stringify(logged).includes(secret)).toBeFalsy();
  expect(logged[1][1].provider).toBe("Razorpay");
});

test("Cloudinary and Razorpay failures surface as service unavailable", async () => {
  jest.spyOn(cloudinary.uploader, "upload").mockImplementation(async () => {
    throw { http_code: 401, message: secret };
  });
  jest.spyOn(Order, "findOne").mockImplementation(async () => ({
    _id: "000000000000000000000001", razorpayOrderId: "order_Test",
  }));
  jest.spyOn(razorpay.payments, "fetch").mockImplementation(async () => {
    throw { statusCode: 401, error: { description: secret } };
  });

  for (const [call, provider] of [
    [() => uploadFile("/unused"), "Cloudinary"],
    [() => PaymentService.verifyPayment("000000000000000000000002", {
      razorpay_order_id: "order_Test", razorpay_payment_id: "pay_Test",
      razorpay_signature: require("node:crypto").createHmac("sha256", config.RazorPay.api_secret)
        .update("order_Test|pay_Test").digest("hex"),
    }), "Razorpay"],
  ]) {
    const failure = call();
    await expect(failure).rejects.toMatchObject({ provider });
    const error = await failure.catch(reason => reason);
    expect(ErrorUtils.getStatusCode(error)).toBe(503);
    expect(JSON.stringify(ErrorUtils.formatError(error))).not.toContain(secret);
  }
});

test("HTTP middleware handles parser failures, 404s and thrown errors consistently", async () => {
  const app = express();
  app.use(express.json({ limit: "100b" }));
  app.post("/parse", (_req, res) => res.sendStatus(204));
  app.get("/sync", BaseController.asyncHandler(() => { throw new Error(secret); }));
  app.get("/async", BaseController.asyncHandler(async () => { throw new Error(secret); }));
  app.use(notFound);
  app.use(errorHandler);
  const base = await startHttp(app);
  const post = body => fetch(base + "/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

  for (const [response, status, message] of [
    [await post(`{"token":"${secret}`), 400, "Malformed JSON request"],
    [await post(JSON.stringify({ token: secret.repeat(20) })), 413, "Request payload is too large"],
    [await fetch(base + "/missing?token=" + secret), 404, "Route not found"],
    [await fetch(base + "/sync"), 500, "Internal server error"],
    [await fetch(base + "/async"), 500, "Internal server error"],
  ]) {
    expect(response.status).toBe(status);
    const parsed = await response.json();
    expect(parsed.error.statusCode).toBe(status);
    expect(parsed.error.message).toBe(message);
    expect(JSON.stringify(parsed).includes(secret)).toBeFalsy();
    expect(parsed.timestamp).toBeTruthy();
    expect("requestId" in parsed).toBeTruthy();
  }
});

test("middleware delegates failures when response headers were already sent", () => {
  const error = new Error("stream interrupted");
  let forwarded;
  errorHandler(error, {}, { headersSent: true }, value => { forwarded = value; });
  expect(forwarded).toBe(error);
});
