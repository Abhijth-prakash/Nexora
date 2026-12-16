const BaseController = require("../baseController");
const CustomerConcernService = require("../../services/CustomerConcernService");
const { submitConcern } = require("../../utils/concernValidation");

exports.submit = BaseController.asyncHandler(async (req, res) => {
  const concern = BaseController.validateRequest(submitConcern, req.body);
  await CustomerConcernService.submit(concern, req.userId);
  BaseController.sendSuccessResponse(res, "Thank you for contacting Nexora. Our support team will review your concern.", null, 201);
});
