const router = require("express").Router();
const { getPromotions } = require("../../controllers/users/couponController");
const { authenticate } = require("../../middilewares/auth");
const { AuthenticationError } = require("../../utils/errors");
const { JsonWebTokenError } = require("jsonwebtoken");

function optionalCustomer(req, res, next) {
  if (!req.cookies?.userToken) return next();
  return authenticate(req, res, error => {
    if (error instanceof AuthenticationError || error instanceof JsonWebTokenError) return next();
    next(error);
  });
}

router.get("/coupons/promotions", optionalCustomer, getPromotions);

module.exports = router;
