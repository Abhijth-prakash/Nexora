const jwt = require("jsonwebtoken");
const logger = require("./logger");
const config = require("../config/config");

const generateUserToken = (payload) => {
  try {
    return jwt.sign({ tokenVersion: 0, ...payload, role: "customer" }, config.JWT.USER_SECRET, {
      expiresIn: config.JWT.EXPIRES_IN, jwtid: require("node:crypto").randomUUID(),
    });
  } catch (error) {
    logger.error("Error generating user token:", error);
    throw new Error("Token generation failed");
  }
};


function verify(token, secret, role) {
  const claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
  if ((role === "customer" && !claims.jti) || claims.role !== role || !Number.isFinite(claims.exp) || !Number.isSafeInteger(claims.tokenVersion) ||
      claims.tokenVersion < 0 || typeof claims.id !== "string" || !/^[a-f0-9]{24}$/i.test(claims.id)) {
    throw new jwt.JsonWebTokenError("Invalid session");
  }
  return claims;
}

const verifyUserToken = token => verify(token, config.JWT.USER_SECRET, "customer");
// Records predating versioned sessions start at zero. Versionless JWTs are rejected.
const versionFilter = version => version === 0 ? { $in: [null, 0] } : version;


// Admin and customer tokens have similar claims. Never share their signing key.
function adminSecret() {
  if (!config.JWT.ADMIN_SECRET || config.JWT.ADMIN_SECRET === config.JWT.USER_SECRET) {
    throw new Error("A distinct admin JWT secret is required");
  }
  return config.JWT.ADMIN_SECRET;
}

const generateAdminToken = (payload) => {
  try {
    return jwt.sign({ tokenVersion: 0, ...payload, role: "admin" }, adminSecret(), {
      expiresIn: config.JWT.ADMIN_TTL,
    });
  } catch (error) {
    logger.error("Error generating admin token:", error);
    throw new Error("Token generation failed");
  }
};


const verifyAdminToken = token => verify(token, adminSecret(), "admin");

module.exports = {
    versionFilter,
    generateUserToken,
    verifyUserToken,
    generateAdminToken,
    verifyAdminToken
}