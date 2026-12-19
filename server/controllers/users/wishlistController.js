const BaseController = require("../baseController");
const WishlistService = require("../../services/wishlistService");
const schemas = require("../../utils/requestValidation");

class WishlistController extends BaseController {
  static add = BaseController.asyncHandler(async (req, res) => {
    const selection = this.validateRequest(schemas.wishlistBody, req.body);
    const { item, created } = await WishlistService.add(req.userId, selection);
    return this.sendSuccessResponse(res, created ? "Added to wishlist" : "Already in wishlist", item, created ? 201 : 200);
  });

  static list = BaseController.asyncHandler(async (req, res) => {
    const query = this.validateRequest(schemas.wishlistQuery, req.query);
    const items = await WishlistService.list(req.userId, query);
    return this.sendSuccessResponse(res, "Wishlist fetched", items);
  });

  static remove = BaseController.asyncHandler(async (req, res) => {
    const { itemId } = this.validateRequest(schemas.wishlistItemParams, req.params);
    const result = await WishlistService.remove(req.userId, itemId);
    return this.sendSuccessResponse(res, "Removed from wishlist", result);
  });

  static status = BaseController.asyncHandler(async (req, res) => {
    const { productId } = this.validateRequest(schemas.wishlistProductParams, req.params);
    const { variantId } = this.validateRequest(schemas.wishlistStatusQuery, req.query);
    const status = await WishlistService.status(req.userId, productId, variantId);
    return this.sendSuccessResponse(res, "Wishlist status fetched", status);
  });
}

module.exports = WishlistController;
