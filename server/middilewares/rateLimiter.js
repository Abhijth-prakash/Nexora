const { createHash } = require("node:crypto");
const { isIP } = require("node:net");
const { ipKeyGenerator, rateLimit } = require("express-rate-limit");
const { rateLimiting } = require("../config/config");
const { RateLimitError } = require("../utils/errors");
const { commonPatterns } = require("../utils/validation");

const RedisRateLimitStore = require("../src/redis/rateLimitStore");

const productionApiPaths = ["/api/auth", "/api/profile", "/api/users", "/api/admin", "/api/contact"];

function ipKey(req) {
  const ip = isIP(req.ip) ? req.ip : req.socket.remoteAddress;
  return ip ? ipKeyGenerator(ip) : "unknown-ip";
}

function emailIdentity(req) {
  const { error, value } = commonPatterns.email.validate(req.body?.email);
  return error ? undefined : value;
}

function accountIdentity(req) {
  return req.userId;
}

function createRateLimiters(settings = rateLimiting, createStore = () => undefined) {
  function limiter(name, policy, identity) {
    return rateLimit({
      ...policy,
      store: createStore(name),
      identifier: name,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      // Express ignores Forwarded and uses X-Forwarded-For only for trusted peers.
      validate: { xForwardedForHeader: false, forwardedHeader: false },
      keyGenerator: identity
        ? req => createHash("sha256").update(identity(req)).digest("hex")
        : ipKey,
      ...(identity && { skip: req => !identity(req) }),
      handler: (_req, _res, next) => next(new RateLimitError("Too many requests. Please try again later.")),
    });
  }

  const protect = (name, policy, identity) => [
    limiter(name, policy),
    ...(identity ? [limiter(`${name}-account`, policy, identity)] : []),
  ];

  return {
    concernReply: limiter("concern-reply", settings.concernReply ?? rateLimiting.concernReply, req => req.AdminId),
    contact: limiter("contact", settings.contact ?? rateLimiting.contact),
    general: limiter("api", settings.general),
    userLogin: protect("user-login", settings.userLogin, emailIdentity),
    adminLogin: protect("admin-login", settings.adminLogin, emailIdentity),
    registration: protect("registration", settings.registration, emailIdentity),
    userForgotPassword: protect("user-forgot-password", settings.passwordRecovery, emailIdentity),
    userResetPassword: protect("user-reset-password", settings.passwordRecovery),
    adminForgotPassword: protect("admin-forgot-password", settings.passwordRecovery, emailIdentity),
    adminResetPassword: protect("admin-reset-password", settings.passwordRecovery),
    resendOtp: protect("resend-otp", settings.otpGeneration, emailIdentity),
    verifyOtp: protect("verify-otp", settings.otpVerification, emailIdentity),
    linkGoogle: protect("link-google", settings.userLogin, accountIdentity),
    requestEmailChange: protect("change-email", settings.otpGeneration, accountIdentity),
    verifyEmailChange: protect("verify-email", settings.otpVerification, accountIdentity),
    sendCodOtp: protect("send-cod-otp", settings.otpGeneration, accountIdentity),
    verifyCodOtp: protect("verify-cod-otp", settings.otpVerification, accountIdentity),
  };
}

const rateLimiters = createRateLimiters(rateLimiting, name =>
  ["contact", "concern-reply"].includes(name) ? new RedisRateLimitStore(name) : undefined
);

function mountGeneralRateLimit(app) {
  app.set("trust proxy", rateLimiting.trustedProxies);
  app.use(productionApiPaths, rateLimiters.general);
}

module.exports = { createRateLimiters, rateLimiters, mountGeneralRateLimit };
