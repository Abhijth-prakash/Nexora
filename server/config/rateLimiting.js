const { isIP } = require("node:net");

function readInteger(name, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;

  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${name} must be a positive integer up to ${maximum}`);
  }
  return value;
}

function policy(name, limit, minutes) {
  return {
    limit: readInteger(`RATE_LIMIT_${name}_MAX`, limit),
    windowMs: readInteger(`RATE_LIMIT_${name}_WINDOW_MS`, minutes * 60_000, 2_147_483_647),
  };
}

function readTrustedProxies(raw) {
  if (!raw?.trim()) return false;

  return raw.split(",").map(entry => {
    const value = entry.trim();
    const [address, prefix, extra] = value.split("/");
    const version = isIP(address);
    const width = version === 4 ? 32 : 128;
    // IPv4-mapped IPv6 ranges must not accidentally trust the entire IPv4 space.
    if (!version || address.includes("%") || extra !== undefined) {
      throw new Error("TRUST_PROXY_ADDRESSES must contain explicit IP addresses or non-global CIDRs");
    }
    const mapped = version === 6 && new URL(`http://[${address}]`).hostname.startsWith("[::ffff:");
    const minimum = mapped ? 97 : 1;
    if (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) < minimum || Number(prefix) > width)) {
      throw new Error("TRUST_PROXY_ADDRESSES must contain explicit IP addresses or non-global CIDRs");
    }
    return value;
  });
}

module.exports = {
  trustedProxies: readTrustedProxies(process.env.TRUST_PROXY_ADDRESSES),
  concernReply: policy("CONCERN_REPLY", 10, 15),
  contact: policy("CONTACT", 5, 15),
  general: policy("GENERAL", 200, 1),
  userLogin: policy("USER_LOGIN", 10, 15),
  adminLogin: policy("ADMIN_LOGIN", 5, 15),
  registration: policy("REGISTRATION", 5, 15),
  passwordRecovery: policy("PASSWORD_RECOVERY", 5, 15),
  otpGeneration: policy("OTP_GENERATION", 3, 10),
  otpVerification: policy("OTP_VERIFICATION", 5, 10),
};
