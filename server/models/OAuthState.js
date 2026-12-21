const mongoose = require("mongoose");

module.exports = mongoose.model("OAuthState", new mongoose.Schema({
  _id: String, // digest of provider state and an independent browser cookie
  purpose: { type: String, enum: ["login", "signup", "link", "reauth"], required: true },
  userId: String,
  session: String,
  expiresAt: { type: Date, expires: 0, required: true },
}));
