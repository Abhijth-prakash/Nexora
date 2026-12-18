const mongoose = require("mongoose");
const { invalidateProducts } = require("../src/redis");

const ReviewSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    variant: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    review: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
  },
  { timestamps: true }
);

// One review per user per variant (variant null = whole-product review)
ReviewSchema.index({ product: 1, variant: 1, user: 1 }, { unique: true });
ReviewSchema.index({ product: 1, createdAt: -1 });
ReviewSchema.index({ product: 1, variant: 1, createdAt: -1 });

// Public reads derive both fields together, including when a legacy product has manually seeded ratings.
ReviewSchema.statics.withRatings = async function (products) {
  if (!products.length) return products;
  const groups = await this.aggregate([
    { $match: { product: { $in: products.map(product => product._id) } } },
    { $group: { _id: { product: "$product", variant: "$variant" }, total: { $sum: "$rating" }, count: { $sum: 1 } } },
  ]);
  const grouped = new Map();
  for (const group of groups) {
    const key = String(group._id.product);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(group);
  }
  const ratingOf = (total, count) => count ? Math.round(total / count * 10) / 10 : 0;
  return products.map(product => {
    const stats = grouped.get(String(product._id)) ?? [];
    const numReviews = stats.reduce((count, group) => count + group.count, 0);
    const total = stats.reduce((sum, group) => sum + group.total, 0);
    const variants = (product.variants ?? []).map(variant => {
      const group = stats.find(item => item._id.variant && String(item._id.variant) === String(variant._id));
      return { ...variant, rating: ratingOf(group?.total, group?.count), numReviews: group?.count ?? 0 };
    });
    return { ...product, variants, numReviews, rating: ratingOf(total, numReviews) };
  });
};

ReviewSchema.statics.recalculateProductRating = async function (
  productId,
  variantId = null
) {
  const pid = new mongoose.Types.ObjectId(productId);
  const Product = mongoose.model("Product");

  // Product-level rating: all reviews for the product, variants included
  const [productStats] = await this.aggregate([
    { $match: { product: pid } },
    { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);

  await Product.findByIdAndUpdate(pid, {
    rating: productStats ? Math.round(productStats.avg * 10) / 10 : 0,
    numReviews: productStats ? productStats.count : 0,
  });

  try {
    // Variant-level rating
    if (variantId) {
      const vid = new mongoose.Types.ObjectId(variantId);
      const [variantStats] = await this.aggregate([
        { $match: { product: pid, variant: vid } },
        { $group: { _id: null, avg: { $avg: "$rating" } } },
      ]);

      await Product.updateOne(
        { _id: pid, "variants._id": vid },
        {
          $set: {
            "variants.$.rating": variantStats
              ? Math.round(variantStats.avg * 10) / 10
              : 0,
          },
        }
      );
    }
  } finally {
    await invalidateProducts([pid]);
  }
};

ReviewSchema.post("save", function () {
  return this.constructor.recalculateProductRating(this.product, this.variant);
});

ReviewSchema.post("findOneAndDelete", function (doc) {
  if (doc)
    return doc.constructor.recalculateProductRating(doc.product, doc.variant);
});

ReviewSchema.post("findOneAndUpdate", function (doc) {
  if (doc)
    return doc.constructor.recalculateProductRating(doc.product, doc.variant);
});

module.exports = mongoose.model("Review", ReviewSchema);