const router = require("express").Router();
const { getPromotions } = require("../../controllers/users/couponController");

router.get("/coupons/promotions", getPromotions);

module.exports = router;
