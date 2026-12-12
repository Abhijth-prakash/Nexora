const BaseController = require("../baseController");
const BannerService = require("../../services/BannerService");
const { BannerValidation, UpdateBannerValidation, BannerVisibilityValidation, Idvalidation } = require("../../utils/validation");

class BannerController extends BaseController {
  static addBanner = BaseController.asyncHandler(async (req, res) => {
    const data = BaseController.validateRequest(BannerValidation, req.body || {});
    const result = await BannerService.addBanner(data, req.file);
    BaseController.sendSuccessResponse(res, "Banner added successfully", result, 201);
  });

  static updateBanner = BaseController.asyncHandler(async (req, res) => {
    const id = BaseController.validateRequest(Idvalidation, req.params.id);
    const data = BaseController.validateRequest(UpdateBannerValidation, req.body || {});
    const result = await BannerService.updateBanner(id, data, req.file);
    BaseController.sendSuccessResponse(res, "Banner updated successfully", result);
  });

  static visibleToggle = BaseController.asyncHandler(async (req, res) => {
    const id = BaseController.validateRequest(Idvalidation, req.params.id);
    const { isVisible } = BaseController.validateRequest(BannerVisibilityValidation, req.body || {});
    const result = await BannerService.visibleToggle(id, isVisible);
    BaseController.sendSuccessResponse(res, "Banner visibility updated successfully", result);
  });
}

module.exports = BannerController;
