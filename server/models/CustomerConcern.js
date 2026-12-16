const mongoose = require("mongoose");

const concernTypes = [
  "General Inquiry", "Order Related", "Payment Issue", "Delivery Issue",
  "Return and Refund", "Product Inquiry", "Account Issue", "Technical Issue", "Other",
];
const concernStatuses = ["pending", "in_progress", "resolved"];

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  username: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  concernType: { type: String, required: true, enum: concernTypes },
  message: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
  status: { type: String, enum: concernStatuses, default: "pending" },
  isRead: { type: Boolean, default: false },
  resolvedAt: Date,
}, { timestamps: true });

schema.index({ createdAt: -1, _id: -1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index({ isRead: 1, createdAt: -1, _id: -1 });
schema.index({ concernType: 1, createdAt: -1, _id: -1 });

module.exports = { CustomerConcern: mongoose.model("CustomerConcern", schema), concernTypes, concernStatuses };
