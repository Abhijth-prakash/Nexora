const mongoose = require("mongoose");
const { ApiResponse } = require("../utils/response");
const { ServiceUnavailableError } = require("../utils/errors");

let pendingPing;

async function isReady() {
  const { connection } = mongoose;
  if (connection.readyState !== 1) return false;

  try {
    // Share concurrent probes without caching a previous readiness result.
    pendingPing ??= connection.db.command({ ping: 1 }, { timeoutMS: 1000 })
      .finally(() => { pendingPing = undefined; });
    const result = await pendingPing;
    return result.ok === 1 && connection.readyState === 1;
  } catch {
    return false;
  }
}

module.exports = async (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (!await isReady()) return ApiResponse.error(res, new ServiceUnavailableError());
  return ApiResponse.success(res, "Ready");
};
