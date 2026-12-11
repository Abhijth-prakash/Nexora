const { ErrorUtils, NotFoundError } = require("../utils/errors");
const logger = require("../utils/logger");
const { ApiResponse } = require("../utils/response");

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  const normalized = ErrorUtils.normalize(error);
  ErrorUtils.logError(error, logger, {
    method: req.method,
    route: req.route?.path,
    requestId: res.locals.requestId,
  }, normalized);
  return ApiResponse.error(res, normalized);
};

const notFound = (_req, _res, next) => next(new NotFoundError("Route not found"));

module.exports = { errorHandler, notFound };
