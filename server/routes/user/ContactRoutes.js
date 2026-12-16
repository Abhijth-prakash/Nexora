const router = require("express").Router();
const { authenticate } = require("../../middilewares/auth");
const { rateLimiters } = require("../../middilewares/rateLimiter");
const { submit } = require("../../controllers/users/customerConcernController");

router.post("/contact", rateLimiters.contact, (req, res, next) => {
  if (req.cookies?.userToken) return authenticate(req, res, next);
  return next();
}, submit);

module.exports = router;
