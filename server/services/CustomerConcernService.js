const { CustomerConcern } = require("../models/CustomerConcern");
const { NotFoundError, ValidationError } = require("../utils/errors");
const escapeRegex = require("../utils/escapeRegex");
const logger = require("../utils/logger");
const Mail = require("../utils/mail");

function requireConcern(concern) {
  if (!concern) throw new NotFoundError("Customer concern not found");
  return concern;
}

class CustomerConcernService {
  static async submit({ username, email, concernType, message }, userId) {
    const concern = await CustomerConcern.create({ username, email, concernType, message, userId });
    logger.info("Customer concern created", { concernId: concern.id, authenticated: Boolean(userId) });
  }

  static async list({ page, limit, search, concernType, status, read, sort }) {
    const pattern = search && new RegExp(escapeRegex(search), "i");
    const filter = {
      ...(concernType && { concernType }),
      ...(status && { status }),
      ...(read && { isRead: read === "read" }),
      ...(pattern && { $or: ["username", "email", "message"].map(field => ({ [field]: pattern })) }),
    };
    const direction = sort === "oldest" ? 1 : -1;
    const [concerns, total, [summary]] = await Promise.all([
      CustomerConcern.aggregate([
        { $match: filter },
        { $sort: { createdAt: direction, _id: direction } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: {
          username: 1, email: 1, concernType: 1, status: 1, isRead: 1, createdAt: 1,
          preview: { $substrCP: ["$message", 0, 120] },
        } },
      ]).option({ maxTimeMS: 2000 }),
      CustomerConcern.countDocuments(filter).maxTimeMS(2000),
      CustomerConcern.aggregate([{ $group: {
        _id: null,
        total: { $sum: 1 },
        unread: { $sum: { $cond: ["$isRead", 0, 1] } },
        pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
        resolved: { $sum: { $cond: [{ $eq: ["$status", "resolved"] }, 1, 0] } },
      } }, { $project: { _id: 0 } }]).option({ maxTimeMS: 2000 }),
    ]);
    return {
      concerns, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: summary ?? { total: 0, unread: 0, pending: 0, resolved: 0 },
    };
  }

  static async details(id) {
    return requireConcern(await CustomerConcern.findById(id).lean());
  }

  static async reply(id, { email, subject, message }, adminId) {
    logger.info("Customer concern reply requested", { concernId: id, adminId });
    const concern = requireConcern(await CustomerConcern.findById(id).select("email username concernType").lean());
    if (email !== concern.email) throw new ValidationError("Recipient does not match this concern");

    await Mail.sendConcernReply({
      email: concern.email, username: concern.username, concernType: concern.concernType, subject, message,
    });
    logger.info("Customer concern reply accepted by mail provider", { concernId: id, adminId });
  }

  static async markRead(id) {
    const concern = await CustomerConcern.findByIdAndUpdate(id, { $set: { isRead: true } }, {
      returnDocument: "after",
    }).lean();
    return requireConcern(concern);
  }

  static async updateStatus(id, status, adminId) {
    const concern = requireConcern(await CustomerConcern.findByIdAndUpdate(id, [{ $set: {
      status,
      resolvedAt: status === "resolved" ? { $ifNull: ["$resolvedAt", "$$NOW"] } : "$$REMOVE",
    } }], { updatePipeline: true, returnDocument: "after" }).lean());
    logger.info("Customer concern status updated", { concernId: id, adminId, status });
    return concern;
  }
}

module.exports = CustomerConcernService;
