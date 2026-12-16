const BaseController = require("../baseController");
const CouponService = require("../../services/CouponService");

exports.getPromotions = BaseController.asyncHandler(async (_req, res) => {
  const promotions = await CouponService.getPromotions();
  res.set("Cache-Control", "no-store");
  BaseController.sendSuccessResponse(res, "Promotional coupons fetched", promotions);
});
