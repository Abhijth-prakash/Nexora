const schemas = require("../../utils/requestValidation");
const WalletService = require("../../services/Walletservice")
const BaseController = require("../baseController")


class WalletController extends BaseController{
static getWallet = BaseController.asyncHandler(
  async (req, res) => {
    const user = req.userId;

    const { page, limit } = BaseController.validateRequest(schemas.walletQuery, req.query);

    const wallet = await WalletService.getWallet(user, { page, limit });

    BaseController.logAction(`fetched wallet for user ${user} (page ${page})`);

    return this.sendSuccessResponse(
      res,
      "wallet fetched successfully",
      wallet,
      200
    );
  }
);

}


module.exports = WalletController