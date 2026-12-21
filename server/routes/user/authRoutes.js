const express = require("express");
const router = express.Router();
const authController = require("../../controllers/users/authController");
const passport= require('passport')
const {authenticate} = require('../../middilewares/auth')
const config = require('../../config/config')

const { rateLimiters } = require("../../middilewares/rateLimiter");

router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

router.post("/register", rateLimiters.registration, authController.register);
router.post("/verify", rateLimiters.verifyOtp, authController.Verify);
const { randomBytes, createHash } = require("node:crypto");
const bcrypt = require("bcrypt");
const OAuthState = require("../../models/OAuthState");
const User = require("../../models/User");
const { asyncHandler } = require("../../controllers/baseController");
const cookie = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
  path: "/api/auth/google/callback" };
const digest = (state, nonce) => createHash("sha256").update(state + "." + nonce).digest("hex");
const failed = res => res.redirect(config.FRONTEND_URL + "/auth/login?error=google");

const start = purpose => asyncHandler(async (req, res, next) => {
  if (Object.keys(req.query).some(key => key !== "signup") || req.body?.code || req.body?.error)
    return failed(res);
  if (purpose === "link") {
    const user = await User.findById(req.userId, "+password +googleId");
    const password = req.body?.currentpassword;
    if (!user?.password || user.googleId || typeof password !== "string" ||
        !await bcrypt.compare(password, user.password)) return failed(res);
  }
  const state = randomBytes(32).toString("hex");
  const nonce = randomBytes(32).toString("hex");
  await OAuthState.create({ _id: digest(state, nonce), purpose, userId: req.userId,
    session: req.sessionClaims?.jti, expiresAt: new Date(Date.now() + 300000) });
  res.cookie("googleState", nonce, { ...cookie, maxAge: 300000 });
  passport.authenticate("google", { session: false, scope: ["profile", "email"],
    prompt: "select_account", state })(req, res, next);
});

router.get("/google", (req, res, next) => start(req.query.signup === "1" ? "signup" : "login")(req, res, next));
router.get("/google/reauth", authenticate, start("reauth"));
router.post("/google/link", authenticate, rateLimiters.linkGoogle,
  express.urlencoded({ extended: false, limit: "2kb" }), start("link"));

router.get("/google/callback", asyncHandler(async (req, res, next) => {
  const { state, code } = req.query;
  const nonce = req.cookies?.googleState;
  if (!nonce || typeof state !== "string" || !/^[a-f0-9]{64}$/.test(state) ||
      typeof code !== "string" || !code || req.query.error) return failed(res);
  const intent = await OAuthState.findOneAndDelete({ _id: digest(state, nonce), expiresAt: { $gt: new Date() } });
  if (!intent) return failed(res);
  res.clearCookie("googleState", cookie);
  req.oauthIntent = intent;
  if (["link", "reauth"].includes(intent.purpose)) return authenticate(req, res, next);
  next();
}), (req, res, next) => {
  const { purpose, userId, session } = req.oauthIntent;
  const sensitive = purpose === "reauth" || purpose === "link";
  if (sensitive && (userId !== req.userId || session !== req.sessionClaims.jti)) return failed(res);
  passport.authenticate("google", { session: false }, (err, user) => {
    if (err || !user) return failed(res);
    if (sensitive) return res.redirect(config.FRONTEND_URL + "/profile/editProfile?" + purpose + "=1");
    req.user = user;
    next();
  })(req, res, next);
}, authController.googleCallback);

router.post("/email/request", authenticate, rateLimiters.requestEmailChange, authController.requestEmailChange);
router.post("/email/verify", authenticate, rateLimiters.verifyEmailChange, authController.verifyEmailChange);

router.post("/login", rateLimiters.userLogin, authController.login)
router.get("/logout",authController.logout)
router.post("/forgetpassword", rateLimiters.userForgotPassword, authController.forgetpassword)
router.post('/resetpassword', rateLimiters.userResetPassword, authController.resetPassword)
router.post('/resendOtp', rateLimiters.resendOtp, authController.resendOtp)
router.post('/changePassword',authenticate,authController.changepassword)
router.post('/editProfile',authenticate,authController.editProfile)
router.get("/user",authenticate,authController.userDetails)



module.exports = router;
