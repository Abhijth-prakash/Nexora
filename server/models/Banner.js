const mongoose = require("mongoose");

const bannerSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  image: {
    url: { type: String, required: true },
    public_id: { type: String, required: true },
  },
  isVisible: { type: Boolean, default: true },
}, { timestamps: true, optimisticConcurrency: true });

bannerSchema.index({ isVisible: 1, createdAt: -1, _id: -1 });

bannerSchema.index({ createdAt: -1, _id: -1 });

module.exports = mongoose.model("Banner", bannerSchema);
