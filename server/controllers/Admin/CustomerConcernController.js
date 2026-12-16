const BaseController = require("../baseController");
const CustomerConcernService = require("../../services/CustomerConcernService");
const { concernId, listConcerns, replyConcern, updateStatus } = require("../../utils/concernValidation");

const idFrom = req => BaseController.validateRequest(concernId, req.params).id;

exports.list = BaseController.asyncHandler(async (req, res) => {
  const query = BaseController.validateRequest(listConcerns, req.query);
  res.set("Cache-Control", "no-store");
  BaseController.sendSuccessResponse(res, "Customer concerns fetched", await CustomerConcernService.list(query));
});

exports.details = BaseController.asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  BaseController.sendSuccessResponse(res, "Customer concern fetched", await CustomerConcernService.details(idFrom(req)));
});

exports.markRead = BaseController.asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  BaseController.sendSuccessResponse(res, "Customer concern marked as read", await CustomerConcernService.markRead(idFrom(req)));
});

exports.updateStatus = BaseController.asyncHandler(async (req, res) => {
  const { status } = BaseController.validateRequest(updateStatus, req.body);
  res.set("Cache-Control", "no-store");
  BaseController.sendSuccessResponse(res, "Customer concern status updated",
    await CustomerConcernService.updateStatus(idFrom(req), status, req.AdminId));
});


exports.reply = BaseController.asyncHandler(async (req, res) => {
  const id = idFrom(req);
  const reply = BaseController.validateRequest(replyConcern, req.body);
  await CustomerConcernService.reply(id, reply, req.AdminId);
  BaseController.sendSuccessResponse(res, "Reply accepted for sending");
});
