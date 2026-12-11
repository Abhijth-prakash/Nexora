class AppError extends Error {
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR", options) {
    super(message, options);

    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = statusCode < 500;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Specific errors
class ValidationError extends AppError {
  constructor(message, details = []) {
    super(message, 400, "VALIDATION_ERROR");
    this.details = details;
  }
}

class AuthenticationError extends AppError {
  constructor(message = "Authentication failed") {
    super(message, 401, "AUTHENTICATION_ERROR");
  }
}

class AuthorizationError extends AppError {
  constructor(message = "Access denied") {
    super(message, 403, "AUTHORIZATION_ERROR");
  }
}

class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404, "NOT_FOUND");
  }
}

class ConflictError extends AppError {
  constructor(message = "Resource conflict") {
    super(message, 409, "CONFLICT");
  }
}

class OTPError extends AppError {
  constructor(message = "Invalid or expired OTP") {
    super(message, 400, "OTP_ERROR");
  }
}

class RateLimitError extends AppError {
  constructor(message = "Too many requests") {
    super(message, 429, "RATE_LIMIT_EXCEEDED");
  }
}

class DatabaseError extends AppError {
  constructor(message = "Database operation failed") {
    super(message, 500, "DATABASE_ERROR");
  }
}

class PayloadTooLargeError extends AppError {
  constructor(message = "Request payload is too large") {
    super(message, 413, "PAYLOAD_TOO_LARGE");
  }
}

class InternalServerError extends AppError {
  constructor() {
    super("Internal server error", 500, "INTERNAL_ERROR");
  }
}

class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable", options) {
    super(message, 503, "SERVICE_UNAVAILABLE", options);
    this.isOperational = true;
  }

  static fromProvider(provider, cause) {
    const error = new ServiceUnavailableError(undefined, { cause });
    error.provider = provider;
    return error;
  }
}

// Factory
class ErrorFactory {
  static validation(message, details) {
    return new ValidationError(message, details);
  }

  static authentication(message) {
    return new AuthenticationError(message);
  }

  static authorization(message) {
    return new AuthorizationError(message);
  }

  static notFound(message) {
    return new NotFoundError(message);
  }

  static conflict(message) {
    return new ConflictError(message);
  }

  static otp(message) {
    return new OTPError(message);
  }

  static rateLimit(message) {
    return new RateLimitError(message);
  }

  static database(message) {
    return new DatabaseError(message);
  }

  static generic(message, statusCode = 500, code = "INTERNAL_ERROR") {
    return new AppError(message, statusCode, code);
  }
}

const HTTP_MESSAGES = {
  400: "Invalid request",
  401: "Authentication required",
  403: "Access denied",
  404: "Resource not found",
  409: "Resource conflict",
  413: "Request payload is too large",
  415: "Unsupported request format",
  429: "Too many requests",
  500: "Internal server error",
  503: "Service temporarily unavailable",
};

class ErrorUtils {
  static fromJoi(error) {
    return new ValidationError("Validation failed", error.details.map(detail => ({
      field: detail.path.join("."),
      message: detail.message.replace(/['"]/g, ""),
    })));
  }

  static normalize(error) {
    if (error instanceof AppError) return error;
    if (error?.isJoi === true && Array.isArray(error.details)) return this.fromJoi(error);

    if (error?.code === 11000) {
      const field = Object.keys(error.keyPattern || error.keyValue || {})[0];
      const label = /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(field || "") ? field : "Field";
      return new ConflictError(`${label} already exists`);
    }

    switch (error?.name) {
      case "ValidationError":
        return new ValidationError("Validation failed", Object.values(error.errors || {}).map(issue => ({
          field: issue.path,
          message: "Invalid value",
        })));
      case "CastError":
        return new ValidationError("Invalid value", [{ field: error.path, message: "Invalid value" }]);
      case "TokenExpiredError":
        return new AuthenticationError("Token expired");
      case "JsonWebTokenError":
      case "NotBeforeError":
        return new AuthenticationError("Invalid token");
      case "MulterError":
        if (["LIMIT_FILE_SIZE", "LIMIT_FIELD_VALUE"].includes(error.code)) {
          return new PayloadTooLargeError("Upload exceeds the allowed size");
        }
        return new ValidationError("Invalid upload");
      case "URIError":
        return new ValidationError("Invalid request URL");
    }

    switch (error?.type) {
      case "entity.parse.failed":
        return new ValidationError("Malformed JSON request");
      case "entity.too.large":
        return new PayloadTooLargeError();
      case "request.aborted":
      case "request.size.invalid":
        return new ValidationError("Invalid request body");
      case "encoding.unsupported":
      case "charset.unsupported":
        return new AppError(HTTP_MESSAGES[415], 415, "UNSUPPORTED_MEDIA_TYPE");
    }

    const status = error?.statusCode ?? error?.status;
    if (status === 503) return new ServiceUnavailableError();
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      return new AppError(HTTP_MESSAGES[status] || "Invalid request", status, this.getDefaultCode(status));
    }
    return new InternalServerError();
  }

  static getStatusCode(error) {
    return this.normalize(error).statusCode;
  }

  static getMessage(error) {
    const { statusCode, message } = this.normalize(error);
    return statusCode >= 500 ? (HTTP_MESSAGES[statusCode] || HTTP_MESSAGES[500]) : message;
  }

  static formatError(error, statusOverride) {
    const normalized = this.normalize(error);
    const statusCode = statusOverride ?? normalized.statusCode;
    const formattedError = {
      success: false,
      error: {
        message: statusCode >= 500 ? (HTTP_MESSAGES[statusCode] || HTTP_MESSAGES[500]) : this.getMessage(normalized),
        code: normalized.code,
        statusCode,
      },
    };

    if (statusCode < 500 && normalized instanceof ValidationError && normalized.details.length) {
      formattedError.error.details = normalized.details;
    }

    return formattedError;
  }

  static getDefaultCode(statusCode) {
    const codes = {
      400: "BAD_REQUEST",
      401: "UNAUTHORIZED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      409: "CONFLICT",
      413: "PAYLOAD_TOO_LARGE",
      415: "UNSUPPORTED_MEDIA_TYPE",
      429: "TOO_MANY_REQUESTS",
      503: "SERVICE_UNAVAILABLE",
    };
    return codes[statusCode] || (statusCode < 500 ? "BAD_REQUEST" : "INTERNAL_ERROR");
  }

  static logError(error, logger, context = {}, normalized = this.normalize(error)) {
    const logData = { ...context, code: normalized.code, statusCode: normalized.statusCode };
    if (normalized.statusCode < 500) {
      logger.warn("Request rejected", logData);
      return;
    }

    // Preserve call sites without logging provider responses, credentials or error messages.
    const stack = typeof error?.stack === "string" ? error.stack : "";
    const frames = stack.split("\n").filter(line => /^\s+at /.test(line)).slice(0, 10);
    logger.error("Request failed", { ...logData, provider: normalized.provider, frames });
  }
}

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  OTPError,
  RateLimitError,
  DatabaseError,
  PayloadTooLargeError,
  InternalServerError,
  ServiceUnavailableError,
  ErrorFactory,
  ErrorUtils,
};