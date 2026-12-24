const BaseController = require("../baseController");
const CouponService = require("../../services/CouponService");

exports.getPromotions = BaseController.asyncHandler(async (req, res) => {
  res.vary("Cookie").set("Cache-Control", req.userId ? "private, no-store" : "no-store");
  const promotions = await CouponService.getPromotions(req.userId);
  BaseController.sendSuccessResponse(res, "Promotional coupons fetched", promotions);
});
