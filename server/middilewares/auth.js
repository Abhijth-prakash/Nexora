const {
  verifyUserToken,
  verifyAdminToken
} = require("../utils/jwt");

const { AuthenticationError } = require("../utils/errors");
const { isObjectIdOrHexString } = require("mongoose");
const Admin = require("../models/Admin");


const User = require("../models/User");

async function customerSession(claims) {
  const user = await User.findById(claims.id).select("name verified banned +tokenVersion +nexusCancellationEpoch").lean();
  if (!user || user.banned || !user.verified || (user.tokenVersion ?? 0) !== claims.tokenVersion ||
      claims.exp * 1000 <= Date.now()) throw new AuthenticationError("Session expired");
  return user;
}

const authenticate = async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const token = req.cookies?.userToken;

    if (!token) {
      throw new AuthenticationError("Authentication required");
    }

    const result = verifyUserToken(token);

    await customerSession(result);
    req.sessionClaims = result;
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

    const admin = await Admin.findById(result.id).select("name email createdAt updatedAt +tokenVersion");

    if (!admin || admin.tokenVersion !== result.tokenVersion) {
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
  customerSession,
  authenticate,
  authenticateAdmin
};