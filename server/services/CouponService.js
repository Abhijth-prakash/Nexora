const escapeRegex = require("../utils/escapeRegex");

const CartService = require("./cartService");
const logger = require("../utils/logger");
const { Coupon,CouponRedemption } = require("../models/Coupon");
const { NotFoundError, ConflictError,ValidationError } = require("../utils/errors");
const mongoose = require('mongoose')

function availableCoupons(now) {
    return {
        isActive: true,
        startDate: { $lte: now },
        expiryDate: { $gt: now },
        $or: [
            { usageLimit: null },
            { $expr: { $lt: ["$usedCount", "$usageLimit"] } },
        ],
    };
}

async function reachedPersonalLimit(user, coupons) {
    if (!user || !coupons.length) return () => false;
    const redemptions = await CouponRedemption.aggregate([
      {
        $match: {
          user: new mongoose.Types.ObjectId(user),
          coupon: { $in: coupons.map(c => c._id) },
        },
      },
      { $group: { _id: "$coupon", count: { $sum: 1 } } },
    ]);

    const counts = new Map(redemptions.map(r => [String(r._id), r.count]));

    return coupon => (counts.get(String(coupon._id)) ?? 0) >= coupon.perUserLimit;
}

class CouponService {
    static async releaseCancelledOrder(order, session) {
        if (order.orderStatus !== "cancelled" || !order.coupon) return false;
        return this.releaseRedemption(order, session);
    }

    static async releaseRedemption(order, session) {
        const removed = await CouponRedemption.deleteOne({
            order: order._id, coupon: order.coupon, user: order.user,
        }, { session });
        if (!removed.deletedCount) return false;

        // Serialize against other redemptions on this coupon, including concurrent cancellations.
        await Coupon.updateOne({ _id: order.coupon, usedCount: { $gt: 0 } },
            { $inc: { usedCount: -1 } }, { session });
        return true;
    }

    // add coupon
    static async addCoupon(data) {
        try {
            const coupon = await Coupon.findOne({ code: data.code });

            if (coupon) {
                throw new ConflictError("Coupon already present");
            }

            const startDate = new Date();

            const newCoupon = new Coupon({
                code: data.code,
                description: data.description,
                discountType: data.discountType,
                discountValue: data.discountValue,
                maxDiscount: data.maxDiscount ?? null,
                minOrderAmount: data.minOrderAmount ?? 0,
                startDate,
                expiryDate: data.expiryDate,
                usageLimit: data.usageLimit ?? null,
                usedCount: 0,
                perUserLimit: data.perUserLimit ?? 1,
                applicableCategories: data.applicableCategories ?? [],
                isActive: data.isActive ?? true,
                isPromoted: data.isPromoted ?? false,
            });

            await newCoupon.save();

            logger.info(`Successfully added new coupon ${data.code}`);

            return true;
        } catch (error) {
            logger.error("Failed to add coupon", error);
            throw error;
        }
    }

    // active toggle
    static async activeToggle(id) {
        try {
            const coupon = await Coupon.findById(id);

            if (!coupon) {
                throw new NotFoundError("Coupon not found");
            }

            coupon.isActive = !coupon.isActive;

            await coupon.save();

            logger.info(
                `Successfully ${coupon.isActive ? "activated" : "deactivated"} coupon ${coupon.code}`
            );

            return coupon;
        } catch (error) {
            logger.error("Failed to toggle coupon active status", error);
            throw error;
        }
    }

    // delete coupon
    static async delete(id) {
        try {
            const coupon = await Coupon.findById(id);

            if (!coupon) {
                throw new NotFoundError("Coupon not found");
            }

            await Coupon.findByIdAndDelete(id);

            logger.info("Coupon deleted successfully", {
                couponId: id,
                code: coupon.code,
            });

            return true;
        } catch (error) {
            logger.error("Error deleting coupon:", {
                id,
                error: error.message,
            });
            throw error;
        }
    }

    // update coupon
    static async update(id, data) {
        try {
            const coupon = await Coupon.findById(id);

            if (!coupon) {
                throw new NotFoundError("Coupon not found");
            }

            const {
                code,
                description,
                discountType,
                discountValue,
                minOrderAmount,
                maxDiscount,
                expiryDate,
                usageLimit,
                perUserLimit,
                applicableCategories,
                isActive,
                isPromoted,
            } = data;

            if (code && code.toUpperCase() !== coupon.code) {
                const existingCoupon = await Coupon.findOne({
                    code: code.trim().toUpperCase(),
                });

                if (
                    existingCoupon &&
                    existingCoupon._id.toString() !== id
                ) {
                    throw new ConflictError(
                        "Coupon with this code already exists"
                    );
                }
            }

            const nextType = discountType ?? coupon.discountType;
            const nextValue = discountValue ?? coupon.discountValue;
            const nextMaximum = maxDiscount === undefined ? coupon.maxDiscount : maxDiscount;

            if (nextType === "percentage" && nextValue > 100) {
                throw new ValidationError("Percentage discount cannot exceed 100");
            }
            if (nextType === "fixed" && nextMaximum != null) {
                throw new ValidationError("Maximum discount is only available for percentage coupons");
            }
            if (expiryDate !== undefined && expiryDate.getTime() !== coupon.expiryDate.getTime() &&
                expiryDate <= new Date()) {
                throw new ValidationError("Expiry date must be in the future");
            }

            if (code !== undefined) coupon.code = code;
            if (description !== undefined) coupon.description = description;
            if (discountType !== undefined) coupon.discountType = discountType;
            if (discountValue !== undefined) coupon.discountValue = discountValue;
            if (minOrderAmount !== undefined) coupon.minOrderAmount = minOrderAmount;
            if (maxDiscount !== undefined) coupon.maxDiscount = maxDiscount;
            if (expiryDate !== undefined) coupon.expiryDate = expiryDate;
            if (usageLimit !== undefined) coupon.usageLimit = usageLimit;
            if (perUserLimit !== undefined) coupon.perUserLimit = perUserLimit;

            if (applicableCategories !== undefined) {
                coupon.applicableCategories = applicableCategories;
            }

            if (isActive !== undefined) coupon.isActive = isActive;
            if (isPromoted !== undefined) coupon.isPromoted = isPromoted;

            await coupon.save();

            logger.info("Coupon updated successfully", {
                couponId: coupon._id,
                code: coupon.code,
            });

            return true;
        } catch (error) {
            logger.error("Error updating coupon:", {
                id,
                error: error.message,
            });

            if (error.code === 11000) {
                throw new ConflictError(
                    "Coupon with this code already exists"
                );
            }

            throw error;
        }
    }




    // get all coupons
    static async getAllCoupons(page = 1, limit = 10, search = "", filter = "") {
        try {
            const currentPage = Math.max(1, Number(page) || 1);
            const pageLimit = Math.max(1, Number(limit) || 10);
            const skip = (currentPage - 1) * pageLimit;

            const query = {};

            // Search by coupon code or description
            if (search && search.trim()) {
                query.$or = [
                    { code: { $regex: escapeRegex(search.trim()), $options: "i" } },
                    { description: { $regex: escapeRegex(search.trim()), $options: "i" } },
                ];
            }

            // Filter by active status
            if (filter === "active") {
                query.isActive = true;
            } else if (filter === "inactive") {
                query.isActive = false;
            }

            const [coupons, totalCoupons, [summary]] = await Promise.all([
                Coupon.find(query)
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(pageLimit)
                    .lean(),

                Coupon.countDocuments(query),
                Coupon.aggregate([{ $group: {
                    _id: null,
                    total: { $sum: 1 },
                    active: { $sum: { $cond: ["$isActive", 1, 0] } },
                } }]),
            ]);

            const counts = await CouponRedemption.aggregate([
                { $match: { coupon: { $in: coupons.map(coupon => coupon._id) } } },
                { $group: { _id: "$coupon", total: { $sum: 1 } } },
            ]);
            const byId = new Map(counts.map(row => [String(row._id), row.total]));
            for (const coupon of coupons) coupon.redemptionCount = byId.get(String(coupon._id)) ?? 0;
            const totalPages = Math.ceil(totalCoupons / pageLimit);

            logger.info("Coupons fetched successfully", {
                page: currentPage,
                totalCoupons,
            });

            return {
                coupons,
                summary: { total: summary?.total ?? 0, active: summary?.active ?? 0 },
                totalPages,
                currentPage,
                totalCoupons,
            };
        } catch (error) {
            logger.error("Failed to fetch coupons", {
                error: error.message,
            });

            throw error;
        }
    }

    // Redemption history is independent of the checkout limit counter.
    static async usage(id, { page, limit }) {
        try {
            if (!await Coupon.exists({ _id: id })) throw new NotFoundError("Coupon not found");
            const [result] = await CouponRedemption.aggregate([
                { $match: { coupon: new mongoose.Types.ObjectId(id) } },
                { $sort: { redeemedAt: -1, _id: -1 } },
                { $facet: {
                    count: [{ $count: "total" }],
                    records: [
                        { $skip: (page - 1) * limit },
                        { $limit: limit },
                        { $lookup: { from: "orders", localField: "order", foreignField: "_id",
                            pipeline: [{ $project: { orderStatus: 1, discountAmount: 1 } }], as: "orders" } },
                        { $lookup: { from: "users", localField: "user", foreignField: "_id",
                            pipeline: [{ $project: { name: 1 } }], as: "users" } },
                        { $project: {
                            redeemedAt: 1, orderId: "$order",
                            customer: { $first: "$users.name" },
                            orderStatus: { $first: "$orders.orderStatus" },
                            discountAmount: { $ifNull: ["$discountAmount", { $first: "$orders.discountAmount" }] },
                        } },
                    ],
                } },
            ]);
            const total = result.count[0]?.total ?? 0;
            return { records: result.records, total, page, totalPages: Math.ceil(total / limit) };
        } catch (error) {
            logger.error("Failed to load coupon usage", { couponId: id, error: error.name });
            throw error;
        }
    }

    static async getByid(id){
        try{
            const coupon =  await Coupon.findById(id)

            if(!coupon){
                throw new NotFoundError('coupon not found')
            }


            logger.info(`fetched coupon ${coupon.code} succefullly`)
            return coupon


        }catch(error){
            logger.error('failed to get coupon')
            throw error
        }
    }



    static async getPromotions(user) {
        const coupons = await Coupon.find({ ...availableCoupons(new Date()), isPromoted: true })
            .sort({ expiryDate: 1, _id: 1 }).limit(2)
            .select("code description discountType discountValue maxDiscount minOrderAmount expiryDate applicableCategories perUserLimit")
            .lean();

        const reachedLimit = await reachedPersonalLimit(user, coupons);
        return coupons.map(coupon => {
            const { _id, perUserLimit, applicableCategories, ...offer } = coupon;
            return {
                ...offer,
                categoryRestricted: Boolean(applicableCategories?.length),
                ...(user && { alreadyRedeemed: reachedLimit(coupon) }),
            };
        });
    }

    //get coupons for user

static async getCouponsForUser(user) {
  try {
    const coupons = await Coupon.find(availableCoupons(new Date()));

    const reachedLimit = await reachedPersonalLimit(user, coupons);

    logger.info("Coupons fetched for user");
    return coupons.filter(c => !reachedLimit(c));
  } catch (error) {
    logger.error("Failed to get coupons for user", error);
    throw error;
  }
}
//validateCoupon

static async validateCoupon(user, selection, cartSnapshot) {
  try {
    const coupon = selection?.code
      ? await Coupon.findOne({ code: selection.code })
      : await Coupon.findById(selection);

    if (!coupon) {
      throw new NotFoundError("Invalid coupon code");
    }

    const now = new Date();

    if (!coupon.isActive) {
      throw new ValidationError("Coupon is inactive");
    }

    if (coupon.startDate > now) {
      throw new ValidationError("Coupon is not active yet");
    }

    if (coupon.expiryDate <= now) {
      throw new ValidationError("Coupon has expired");
    }

    if (
      coupon.usageLimit !== null &&
      coupon.usedCount >= coupon.usageLimit
    ) {
      throw new ConflictError(
        "Coupon usage limit has been reached"
      );
    }

    const redemptionCount = await CouponRedemption.countDocuments({
      coupon: coupon._id,
      user: user,
    });

    if (redemptionCount >= coupon.perUserLimit) {
      throw new ConflictError(
        "You have already reached the usage limit for this coupon"
      );
    }

    // Only server callers supply a snapshot, including Buy Now selections priced from Product.
    const cart = cartSnapshot ?? await CartService.getCart(user);
    const items = cart.items.filter(item => item.available);
    if (!items.length) throw new ValidationError("No available items for this coupon");

    const orderAmount = Math.round((cart.subtotal + Number.EPSILON) * 100) / 100;
    const missing = Math.round(coupon.minOrderAmount * 100) - Math.round(orderAmount * 100);
    if (missing > 0) {
      throw new ValidationError(`Add ₹${(missing / 100).toFixed(2)} more to unlock this coupon`);
    }

    const allowed = new Set(coupon.applicableCategories.map(String));
    if (allowed.size && items.some(item => !allowed.has(String(item.category)))) {
      throw new ConflictError("Coupon is not applicable to all items in your order");
    }

    let discount = 0;

    if (coupon.discountType === "percentage") {
      discount = (orderAmount * coupon.discountValue) / 100;

      if (
        coupon.maxDiscount !== null &&
        coupon.maxDiscount !== undefined &&
        discount > coupon.maxDiscount
      ) {
        discount = coupon.maxDiscount;
      }
    } else {
      discount = coupon.discountValue;
    }

    // Discount must not exceed the order amount.
    discount = Math.min(discount, orderAmount);

    // Round to two decimal places.
    discount = Math.round((discount + Number.EPSILON) * 100) / 100;

    return {
      coupon: {
        _id: coupon._id,
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        maxDiscount: coupon.maxDiscount,
      },
      discount,
      finalAmount: Math.round(
        (orderAmount - discount + Number.EPSILON) * 100
      ) / 100,
    };
  } catch (error) {
    logger.debug("Coupon preview unavailable");
    throw error;
  }
}



}

module.exports = CouponService;
