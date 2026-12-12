const BaseController = require("../baseController");
const BannerService = require("../../services/BannerService");

class BannerController extends BaseController {
  static getBanners = BaseController.asyncHandler(async (req, res) => {
    const result = await BannerService.getBanners();
    res.set("Cache-Control", "no-store");
    BaseController.sendSuccessResponse(res, "Banners fetched successfully", result);
  });
}

module.exports = BannerController;
