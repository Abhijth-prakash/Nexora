const Wishlist = require("../models/Wishlist");
const Product = require("../models/Product");
const CouponService = require("./CouponService");
const { NotFoundError, ConflictError } = require("../utils/errors");
const logger = require("../utils/logger");

const fields = "name brand color price stock images size category variants._id variants.price variants.stock variants.images variants.size variants.color";

function present(entry, product, coupons = []) {
  const item = {
    _id: entry._id, productId: entry.product, variantId: entry.variantId, addedAt: entry.createdAt,
  };
  const variant = entry.variantId && product?.variants?.find(v => v._id.equals(entry.variantId));
  if (!product || (entry.variantId && !variant)) return { ...item, available: false };

  const selection = variant || product;
  // Coupons are conditional checkout offers, never a change to the catalog price.
  const offers = coupons.filter(c => c.minOrderAmount <= selection.price &&
    (!c.applicableCategories.length || c.applicableCategories.some(id => id.equals(product.category))))
    .map(({ code, discountType, discountValue, maxDiscount }) => ({ code, discountType, discountValue, maxDiscount }));

  return {
    ...item, available: true, name: product.name, brand: product.brand,
    color: selection.color, price: selection.price, stock: selection.stock,
    image: selection.images?.[0] || product.images?.[0] || null,
    sizes: selection.size?.length ? selection.size : product.size ?? [], offers,
  };
}

class WishlistService {
  static async add(user, { productId, variantId = null }) {
    const product = await Product.findOne({ _id: productId, visible: true }).select(fields).lean();
    if (!product) throw new NotFoundError("Product not found");
    if (variantId && !product.variants?.some(v => v._id.equals(variantId))) {
      throw new NotFoundError("Variant not found");
    }

    const selection = { user, product: productId, variantId };
    try {
      const entry = await Wishlist.create(selection);
      logger.info("Wishlist item added", { user, itemId: entry._id });
      return { created: true, item: present(entry, product) };
    } catch (error) {
      // The unique index arbitrates simultaneous writes. Other failures are logged by errorHandler.
      if (error.code !== 11000) throw error;
      const existing = await Wishlist.findOne(selection).lean();
      if (!existing) throw new ConflictError("Wishlist changed. Please try again.");
      return { created: false, item: present(existing, product) };
    }
  }

  static async list(user, { page = 1, limit } = {}) {
    const query = Wishlist.find({ user }).sort({ createdAt: -1, _id: -1 });
    if (limit) query.skip((page - 1) * limit).limit(limit);
    const entries = await query.lean();
    if (!entries.length) return [];

    // Keep the original references so removed or hidden products can still be unsaved.
    const [products, coupons] = await Promise.all([
      Product.find({ _id: { $in: entries.map(entry => entry.product) }, visible: true }).select(fields).lean(),
      CouponService.getCouponsForUser(user),
    ]);
    const byId = new Map(products.map(product => [String(product._id), product]));
    return entries.map(entry => present(entry, byId.get(String(entry.product)), coupons));
  }

  static async remove(user, itemId) {
    const entry = await Wishlist.findOneAndDelete({ _id: itemId, user });
    if (!entry) throw new NotFoundError("Wishlist item not found");
    logger.info("Wishlist item removed", { user, itemId });
    return { itemId: entry._id };
  }

  static async status(user, productId, variantId = null) {
    const entry = await Wishlist.exists({ user, product: productId, variantId });
    return entry ? { isWishlisted: true, itemId: entry._id } : { isWishlisted: false };
  }
}

module.exports = WishlistService;
