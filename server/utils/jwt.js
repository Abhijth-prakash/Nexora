const jwt = require("jsonwebtoken");
const logger = require("./logger");
const config = require("../config/config");

const generateUserToken = (payload) => {
  try {
    return jwt.sign(payload, config.JWT.USER_SECRET, {
      expiresIn: config.JWT.EXPIRES_IN,
    });
  } catch (error) {
    logger.error("Error generating user token:", error);
    throw new Error("Token generation failed");
  }
};


const verifyUserToken = token => jwt.verify(token, config.JWT.USER_SECRET);


// Admin and customer tokens have similar claims. Never share their signing key.
function adminSecret() {
  if (!config.JWT.ADMIN_SECRET || config.JWT.ADMIN_SECRET === config.JWT.USER_SECRET) {
    throw new Error("A distinct admin JWT secret is required");
  }
  return config.JWT.ADMIN_SECRET;
}

const generateAdminToken = (payload) => {
  try {
    return jwt.sign(payload, adminSecret(), {
      expiresIn: config.JWT.EXPIRES_IN,
    });
  } catch (error) {
    logger.error("Error generating admin token:", error);
    throw new Error("Token generation failed");
  }
};


const verifyAdminToken = token => jwt.verify(token, adminSecret(), { algorithms: ["HS256"] });

module.exports = {
    generateUserToken,
    verifyUserToken,
    generateAdminToken,
    verifyAdminToken
}