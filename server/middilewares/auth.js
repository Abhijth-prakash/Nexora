const {
  verifyUserToken,
  verifyAdminToken
} = require("../utils/jwt");

const { AuthenticationError } = require("../utils/errors");
const { isObjectIdOrHexString } = require("mongoose");
const Admin = require("../models/Admin");


const authenticate = (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const token = req.cookies?.userToken;

    if (!token) {
      throw new AuthenticationError("Authentication required");
    }

    const result = verifyUserToken(token);

    req.userId = result.id;

    next();

  } catch (error) {
    next(error);
  }
};


const authenticateAdmin = async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const token = req.cookies?.adminToken;

    if (!token) {
      throw new AuthenticationError("Authentication required");
    }

    const result = verifyAdminToken(token);

    if (!isObjectIdOrHexString(result.id) || !Number.isFinite(result.exp)) {
      throw new AuthenticationError("Invalid token");
    }

    const admin = await Admin.findById(result.id).select("name email createdAt updatedAt");

    if (!admin) {
      throw new AuthenticationError("Authentication required");
    }

    req.AdminId = result.id;
    req.AdminEmail = admin.email;
    req.admin = admin;
    req.adminExpiresAt = result.exp * 1000;

    next();

  } catch (error) {
    next(error);
  }
};


module.exports = {
  authenticate,
  authenticateAdmin
};