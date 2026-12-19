const mongoose = require("mongoose");

// Each document is one saved selection. createdAt is the date it was added.
const wishlistSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
}, { timestamps: true });

wishlistSchema.index({ user: 1, product: 1, variantId: 1 }, { unique: true });
wishlistSchema.index({ user: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model("Wishlist", wishlistSchema);
