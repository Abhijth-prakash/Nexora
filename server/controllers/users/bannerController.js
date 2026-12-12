const BaseController = require("../baseController");
const BannerService = require("../../services/BannerService");

class BannerController extends BaseController {
  static getBanners = BaseController.asyncHandler(async (req, res) => {
    const result = await BannerService.getBanners();
    BaseController.sendSuccessResponse(res, "Banners fetched successfully", result);
  });
}

module.exports = BannerController;
