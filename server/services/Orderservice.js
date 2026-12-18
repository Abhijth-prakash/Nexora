const { normalizePhone } = require("../utils/phone");
const escapeRegex = require("../utils/escapeRegex");
const Cart = require("../models/Cart")
const logger = require("../utils/logger")
const { NotFoundError, ConflictError,ValidationError, AuthenticationError } = require("../utils/errors");
const { Coupon,CouponRedemption } = require("../models/Coupon");
const Address = require("../models/Address");
const CartService = require("./cartService");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const {
  invalidateProducts, mirrorReservation, removeReservationMirror, reservationProductIds, RESERVATION_TTL,
} = require("../src/redis");
const StockReservation = require("../models/StockReservation");
const razorpay = require("../config/razorpay");
const Order = require("../models/Order");
const config = require('../config/config')
const crypto = require("crypto");
const User = require("../models/User");
const Mail = require('../utils/mail')
const Wallet = require('../models/Wallet')
const WalletService = require('./Walletservice')

const fullOrderRefundsToWallet = order => ["paid", "partially_refunded"].includes(order.paymentStatus) &&
  ["wallet", "razorpay"].includes(order.paymentMethod);

const toPaise = n => Math.round((n || 0) * 100);
const recordedItemRefund = order => (order.items ?? []).reduce((total, item) =>
  total + (item.refund?.status === "completed" ? toPaise(item.refund.amount) : 0), 0);
const remainingRefund = order => Math.max(0,
  toPaise(order.totalAmount) - Math.max(toPaise(order.refundedAmount), recordedItemRefund(order))
) / 100;


async function walletRefundTotals(user, orderIds, session) {
  if (!orderIds.length) return new Map();
  const query = Wallet.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(user) } },
    { $unwind: "$transactions" },
    { $match: { "transactions.type": "credit", "transactions.reason": "refund",
      "transactions.order": { $in: orderIds } } },
    { $group: { _id: "$transactions.order", amount: { $sum: "$transactions.amount" } } },
  ]);
  if (session) query.session(session);
  return new Map((await query).map(credit => [String(credit._id), credit.amount]));
}

class OrderService{

    //stockvalidation
   static async StockValidation(user, buyNowItem = null) {
    try {
        if (buyNowItem) {
            const { productId, variantId, quantity = 1, size = null } = buyNowItem;

            if (!productId || !mongoose.isValidObjectId(productId)) {
                throw new ValidationError("Invalid product id");
            }
            if (variantId && !mongoose.isValidObjectId(variantId)) {
                throw new ValidationError("Invalid variant id");
            }

            const qty = Math.max(1, parseInt(quantity, 10) || 1);

            const product = await Product.findOne({ _id: productId, visible: true });
            if (!product) {
                throw new NotFoundError("Product not found");
            }

            let availableStock = product.stock;
            let validSizes = product.size;

            if (variantId) {
                const variant = product.variants.id(variantId);
                if (!variant) {
                    throw new NotFoundError(`Variant not found for ${product.name}`);
                }
                availableStock = variant.stock;
                validSizes = variant.size?.length > 0 ? variant.size : product.size;
            }

            if (validSizes && validSizes.length > 0 && size) {
                if (!validSizes.includes(size)) {
                    throw new ValidationError("Please select a valid size");
                }
            }

            if (availableStock < qty) {
                throw new ConflictError(
                    `Insufficient stock for ${product.name}. Available: ${availableStock}, Requested: ${qty}`
                );
            }

            logger.info("Stock validation successful for buy now item", {
                productId,
                variantId,
                quantity: qty,
            });

            return {
                items: [
                    {
                        product,
                        variantId: variantId || null,
                        quantity: qty,
                        size: size || null,
                    },
                ],
            };
        }

        const cart = await Cart.findOne({
            user: user
        }).populate("items.product");

        if (!cart) {
            throw new NotFoundError("Cart not found");
        }

        if (!cart.items.length) {
            throw new ConflictError("Your cart is empty");
        }

        for (const item of cart.items) {
            const product = item.product;

            if (!product) {
                throw new NotFoundError("Product not found");
            }

            let availableStock;

            if (item.variantId) {
                const variant = product.variants.id(item.variantId);

                if (!variant) {
                    throw new NotFoundError(
                        `Variant not found for ${product.name}`
                    );
                }

                availableStock = variant.stock;
            } else {
                availableStock = product.stock;
            }

            if (availableStock < item.quantity) {
                throw new ConflictError(
                    `Insufficient stock for ${product.name}. Available: ${availableStock}, Requested: ${item.quantity}`
                );
            }
        }


        logger.info('stock validation succesfull')
        return cart;
    
    } catch (error) {
        logger.error("Failed to place the order", { error });
        throw error;
    }
}



    //order summary
  static async orderSummary(user, couponId, buyNowItem = null) {
  try {
    let subtotal = 0;
    let itemsForSummary = [];

    if (buyNowItem) {
      const { productId, variantId, quantity = 1, size = null } = buyNowItem;

      if (!productId || !mongoose.isValidObjectId(productId)) {
        throw new ValidationError("Invalid product id");
      }
      if (variantId && !mongoose.isValidObjectId(variantId)) {
        throw new ValidationError("Invalid variant id");
      }

      const qty = Math.max(1, parseInt(quantity, 10) || 1);

      const product = await Product.findOne({ _id: productId, visible: true });
      if (!product) {
        throw new NotFoundError("Product not found");
      }

      let unitPrice = product.price;
      let variant = null;

      if (variantId) {
        variant = product.variants.id(variantId);
        if (!variant) {
          throw new NotFoundError("Variant not found");
        }
        unitPrice = variant.price;
      }

      subtotal = unitPrice * qty;

      itemsForSummary = [
        {
          _id: product._id,
          productId: product._id,
          variantId: variantId || null,
          name: product.name,
          brand: product.brand,
          color: variant?.color || product.color || null,
          price: unitPrice,
          quantity: qty,
          size: size || null,
          category: product.category,
          image:
            (variant?.images?.length ? variant.images[0] : product.images?.[0]) ||
            null,
          lineTotal: unitPrice * qty,
        },
      ];
    } else {
      const cart = await Cart.findOne({ user }).populate("items.product");

      if (!cart) {
        throw new NotFoundError("Cart not found");
      }

      // Calculate subtotal
      subtotal = cart.items.reduce((total, item) => {
        const product = item.product;

        if (!product) {
          throw new NotFoundError("Product in cart not found");
        }

        let price = product.price;
        if (item.variantId) {
          const variant = product.variants.id(item.variantId);
          if (variant) {
            price = variant.price;
          }
        }

        return total + price * item.quantity;
      }, 0);
    }

    let discount = 0;
    let finalAmount = subtotal;
    let coupon = null;

    if (couponId) {
      coupon = await Coupon.findById(couponId);

      if (!coupon) {
        throw new NotFoundError("Coupon not found");
      }

      // Validate coupon state
      const now = new Date();
      if (!coupon.isActive) {
        throw new ValidationError("Coupon is inactive");
      }
      if (coupon.startDate > now) {
        throw new ValidationError("Coupon is not active yet");
      }
      if (coupon.expiryDate < now) {
        throw new ValidationError("Coupon has expired");
      }
      if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
        throw new ConflictError("Coupon usage limit has been reached");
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

      if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) {
        throw new ValidationError(
          `Minimum order amount of ₹${coupon.minOrderAmount} is required to use this coupon`
        );
      }

      // Check applicable categories
      if (coupon.applicableCategories && coupon.applicableCategories.length > 0) {
        let categoriesToCheck = [];
        if (buyNowItem) {
          const prod = itemsForSummary[0];
          if (prod && prod.category) {
            categoriesToCheck.push(prod.category.toString());
          }
        } else {
          const cart = await Cart.findOne({ user }).populate("items.product");
          if (cart) {
            categoriesToCheck = cart.items
              .map((i) => i.product?.category?.toString())
              .filter(Boolean);
          }
        }

        const isApplicable = categoriesToCheck.some((catId) =>
          coupon.applicableCategories.some(
            (appCat) => appCat.toString() === catId
          )
        );

        if (!isApplicable) {
          throw new ConflictError(
            "Coupon is not applicable to items in your order"
          );
        }
      }

      // Calculate discount
      if (coupon.discountType === "percentage") {
        discount = (subtotal * coupon.discountValue) / 100;

        if (coupon.maxDiscount !== null) {
          discount = Math.min(discount, coupon.maxDiscount);
        }
      } else {
        discount = coupon.discountValue;
      }

      // Discount cannot exceed subtotal
      discount = Math.min(discount, subtotal);
      discount = Math.round(discount * 100) / 100;

      finalAmount = subtotal - discount;
    }

    return {
      subtotal,
      discount,
      finalAmount,
      coupon: coupon
        ? {
            _id: coupon._id,
            code: coupon.code,
            discountType: coupon.discountType,
            discountValue: coupon.discountValue,
          }
        : null,
      ...(buyNowItem ? { items: itemsForSummary } : {}),
    };
  } catch (error) {
    logger.error("Failed to calculate order summary", { error });
    throw error;
  }
}


//release the user's existing active reservations
static async releaseUserReservations(user) {
  const session = await mongoose.startSession();
  const released = []; // CHANGED: collects released reservations for logging

  try {
    await session.withTransaction(async () => {
      released.length = 0; // reset in case the transaction is retried

      let reservation;

      // findOneAndDelete is atomic, so stock is restored only once
      while (
        (reservation = await StockReservation.findOneAndDelete(
          { user, status: "reserved" },
          { session }
        ))
      ) {
        const previous = reservation.orderId && await Order.findById(reservation.orderId)
          .select("+razorpayCreating").session(session);
        if (previous) {
          if (previous.razorpayCreating || previous.razorpayOrderId || previous.orderStatus !== "payment_pending") {
            throw new ConflictError("Finish or resolve the existing payment before starting another checkout.");
          }
          previous.orderStatus = "cancelled";
          previous.cancelReason = "Replaced by a new checkout";
          previous.cancelledBy = "system";
          previous.trackingDates.cancelled = new Date();
          await previous.save({ session });
        }
        for (const item of reservation.items) {
          let result;

          if (item.variantId) {
            result = await Product.updateOne(
              {
                _id: item.product,
                "variants._id": item.variantId,
              },
              {
                $inc: {
                  "variants.$.stock": item.quantity,
                },
              },
              { session }
            );
          } else {
            result = await Product.updateOne(
              { _id: item.product },
              { $inc: { stock: item.quantity } },
              { session }
            );
          }

          if (result.modifiedCount !== 1) {
            throw new Error(
              `Failed to restore stock for product ${item.product}`
            );
          }
        }

        released.push({
          reservationId: reservation._id,
          items: reservation.items,
        });
      }
    });

    if (released.length) {
      const items = released.flatMap(reservation => reservation.items);
      await Promise.all([
        invalidateProducts(reservationProductIds(items)),
        ...released.map(r => removeReservationMirror({ _id: r.reservationId, user, items: r.items })),
      ]);
    }

    // CHANGED: log only after the transaction has committed
    for (const r of released) {
      logger.info("Previous reservation released and stock restored", {
        user,
        reservationId: r.reservationId,
        items: r.items,
      });
    }
  } catch (error) {
    logger.error("Failed to release previous reservations", { error });
    throw error;
  } finally {
    await session.endSession();
  }
}






//caluclating discounr rate for item
static allocateDiscount(items, totalDiscount) {
  const toPaise = (n) => Math.round(n * 100);

  const lineTotals = items.map((i) => toPaise(i.price) * i.quantity);
  const subtotal = lineTotals.reduce((sum, t) => sum + t, 0);
  const discount = Math.min(toPaise(totalDiscount || 0), subtotal);

  let allocated = 0;
  return items.map((item, idx) => {
    const isLast = idx === items.length - 1;
    const share = isLast
      ? discount - allocated
      : subtotal > 0
      ? Math.floor((discount * lineTotals[idx]) / subtotal)
      : 0;

    allocated += share;

    return {
      ...item,
      discountShare: share / 100,
      finalAmount: (lineTotals[idx] - share) / 100,
    };
  });
}



//generate order
static async GenerateOrder(user, data) {
  const session = await mongoose.startSession();

  try {
    const { addressId, couponId, isBuyNow, buyNowItem } = data;

    if (!mongoose.isValidObjectId(addressId)) {
      throw new ValidationError("Invalid address");
    }
    if (couponId && !mongoose.isValidObjectId(couponId)) {
      throw new ValidationError("Invalid coupon");
    }

    // ---- Lookups ----
    const address = await Address.findOne({ _id: addressId, user });
    if (!address) {
      throw new NotFoundError("Address not found");
    }

    if (!normalizePhone(address.phone, address.country)) {
      throw new ValidationError("Update the delivery address with a valid phone number before checkout.");
    }

    await this.releaseUserReservations(user);

    const checkoutData = isBuyNow
      ? await this.StockValidation(user, buyNowItem)
      : await this.StockValidation(user);

    if (!checkoutData || !checkoutData.items || checkoutData.items.length === 0) {
      throw new ValidationError(
        isBuyNow ? "Invalid Buy Now item" : "Your cart is empty"
      );
    }

    const summary = isBuyNow
      ? await this.orderSummary(user, couponId, buyNowItem)
      : await this.orderSummary(user, couponId);

    if (!summary || !(summary.finalAmount > 0)) {
      throw new ValidationError("Invalid order amount");
    }

    const reservationId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const expiresAt = new Date(Date.now() + RESERVATION_TTL * 1000);

    const reservationItems = [];
    const orderItems = [];

    await session.withTransaction(async () => {
      reservationItems.length = 0;
      orderItems.length = 0;

      for (const item of checkoutData.items) {
        const product = item.product;
        if (!product) {
          throw new NotFoundError("Product not found");
        }

        const quantity = item.quantity;
        let stockUpdate;
        let price;

        if (item.variantId) {
          const variant = product.variants.id(item.variantId);
          if (!variant) {
            throw new NotFoundError("Variant not found");
          }
          price = variant.price;

          stockUpdate = await Product.updateOne(
            {
              _id: product._id,
              variants: {
                $elemMatch: {
                  _id: item.variantId,
                  stock: { $gte: quantity },
                },
              },
            },
            { $inc: { "variants.$.stock": -quantity } },
            { session }
          );
        } else {
          price = product.price;

          stockUpdate = await Product.updateOne(
            { _id: product._id, stock: { $gte: quantity } },
            { $inc: { stock: -quantity } },
            { session }
          );
        }

        if (stockUpdate.modifiedCount !== 1) {
          throw new ConflictError(
            `Insufficient stock for ${product.name}. Please try again.`
          );
        }

        reservationItems.push({
          product: product._id,
          variantId: item.variantId || null,
          quantity,
        });

        orderItems.push({
          product: product._id,
          variantId: item.variantId || null,
          quantity,
          price,
          size: item.size ?? null,
          name: product.name,
          color: (item.variantId ? product.variants.id(item.variantId)?.color : product.color) ?? null,
          image: (item.variantId ? product.variants.id(item.variantId)?.images?.[0] : null) ?? product.images?.[0] ?? null,
        });
      }

    
      const itemsWithDiscount = this.allocateDiscount(orderItems, summary.discount);

    
      const itemsTotal = itemsWithDiscount.reduce((sum, i) => sum + i.finalAmount, 0);
      if (Math.abs(itemsTotal - summary.finalAmount) > 0.01) {
        logger.warn("Item totals do not match order total", {
          orderId,
          itemsTotal,
          finalAmount: summary.finalAmount,
        });
      }

      await StockReservation.create(
        [
          {
            _id: reservationId,
            user,
            items: reservationItems,
            totalAmount: summary.finalAmount,
            coupon: summary.coupon?._id,
            orderId,
            status: "reserved",
            expiresAt,
          },
        ],
        { session }
      );

      await Order.create(
        [
          {
            _id: orderId,
            user,
            items: itemsWithDiscount, 
            address: addressId,
            deliveryAddress: {
              fullName: address.fullName, phone: normalizePhone(address.phone, address.country),
              address: address.address, city: address.city, state: address.state,
              zipCode: address.zipCode, country: address.country,
            },
            totalAmount: summary.finalAmount,
            coupon: summary.coupon?._id || null,
            paymentStatus: "pending",
            subtotal: summary.subtotal,
            discountAmount: summary.discount,
            isBuyNow: Boolean(isBuyNow),
          },
        ],
        { session }
      );
    });

    await Promise.all([
      invalidateProducts(reservationProductIds(reservationItems)),
      mirrorReservation({ _id: reservationId, user, items: reservationItems, expiresAt }),
    ]);

    logger.info("Stock reserved and order created", {
      user,
      reservationId,
      orderId,
      expiresAt,
      isBuyNow: Boolean(isBuyNow),
    });

    return {
      orderId,
      reservationId,
      expiresAt,
      address,
      summary,
      user,
    };
  } catch (error) {
    logger.error("Failed to verify checkout details", { error });
    throw error;
  } finally {
    await session.endSession();
  }
}




//delete expired
static async expireReservation(reservationId) {
  const session = await mongoose.startSession();
  let expired = null;

  try {
    await session.withTransaction(async () => {
      expired = null;

      const reservation = await StockReservation.findOne({
        _id: reservationId,
        status: "reserved",
        expiresAt: { $lte: new Date() },
      }).session(session);

      if (!reservation) return;

      // Payment confirmation can commit just before it deletes the reservation.
      if (reservation.orderId && await Order.exists({
        _id: reservation.orderId,
        paymentStatus: { $in: ["paid", "cod", "refunded", "partially_refunded"] },
      }).session(session)) return;

      const deleted = await StockReservation.deleteOne({
        _id: reservationId,
        status: "reserved",
        expiresAt: { $lte: new Date() },
      }).session(session);

      if (deleted.deletedCount !== 1) return;

      // Restore the reserved stock
      for (const item of reservation.items) {
        const result = item.variantId
          ? await Product.updateOne(
              { _id: item.product, "variants._id": item.variantId },
              { $inc: { "variants.$.stock": item.quantity } },
              { session }
            )
          : await Product.updateOne(
              { _id: item.product },
              { $inc: { stock: item.quantity } },
              { session }
            );

        if (result.modifiedCount !== 1) {
          throw new Error(`Failed to restore stock for product ${item.product}`);
        }
      }

      // Cancel the unpaid order linked to this reservation
      if (reservation.orderId) {
        await Order.updateOne(
          {
            _id: reservation.orderId,
            paymentStatus: "pending",
            orderStatus: { $ne: "cancelled" },
          },
          {
            $set: {
              orderStatus: "cancelled",
              cancelReason: "Payment not completed in time",
              cancelledBy: "system",
              "trackingDates.cancelled": new Date(),
            },
          },
          { session }
        );
      }

      expired = reservation;
    });

    if (expired) {
      await Promise.all([
        invalidateProducts(reservationProductIds(expired.items)),
        removeReservationMirror(expired),
      ]);
      logger.info("Reservation expired, stock restored and order cancelled", {
        reservationId: expired._id,
        orderId: expired.orderId,
        user: expired.user,
        items: expired.items,
      });
    }
  } catch (error) {
    logger.error("Failed to expire stock reservation", { reservationId, error });
    throw error;
  } finally {
    await session.endSession();
  }
}


//getorder
static async getOrders(user, page = 1, search = "", filters) {
  try {
    const limit = 10;
    const currentPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (currentPage - 1) * limit;

    const query = {
      user,
      paymentStatus: { $ne: "pending" },
    };

    // Search by order ID (partial match, e.g. the last 8 chars shown in the UI)
    const term = String(search).trim().replace(/^#\s*/, "");

    if (term) {
      if (/^[a-f\d]{24}$/i.test(term)) query._id = new mongoose.Types.ObjectId(term);
      else {
      // Partial references match the displayed suffix within this customer's orders.
      const escaped = escapeRegex(term);

      query.$expr = {
        $regexMatch: {
          input: { $toString: "$_id" },
          regex: `${escaped}$`,
          options: "i",
        },
      };
      }
    }

    if (filters) {
      if (filters.status) query.orderStatus = filters.status;
      if (filters.from || filters.to) query.createdAt = {
        ...(filters.from && { $gte: new Date(filters.from) }),
        ...(filters.to && { $lte: new Date(filters.to) }),
      };
      const [result] = await Order.aggregate([
        { $match: { ...query, user: new mongoose.Types.ObjectId(user) } },
        ...(filters.productName ? [
          { $lookup: {
            from: Product.collection.name, localField: "items.product", foreignField: "_id", as: "productMatches",
            pipeline: [{ $match: { name: new RegExp(escapeRegex(filters.productName), "i") } }, { $project: { _id: 1 } }],
          } },
          { $match: { "productMatches.0": { $exists: true } } },
        ] : []),
        { $facet: {
          orders: [
            { $sort: { createdAt: -1, _id: -1 } }, { $skip: skip }, { $limit: limit },
            { $project: { "items.product": 1, orderStatus: 1, paymentStatus: 1, paymentMethod: 1, totalAmount: 1, createdAt: 1 } },
          ],
          count: [{ $count: "total" }],
        } },
      ]).option({ maxTimeMS: 1500 });
      const orders = await Order.populate(result.orders, { path: "items.product", select: "name" });
      const totalOrders = result.count[0]?.total ?? 0;
      return { orders, currentPage, totalOrders, totalPages: Math.ceil(totalOrders / limit) };
    }

    const [orders, totalOrders] = await Promise.all([
      Order.find(query)
        .populate("items.product")
        .populate("address")
        .populate("coupon")
        .populate('return')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Order.countDocuments(query),
    ]);

    // Historical order fields can disagree with completed wallet credits.
    const cancelled = orders.filter(order => order.orderStatus === "cancelled" ||
      order.items.some(item => item.status === "cancelled"));
    const refundTotals = await walletRefundTotals(user, cancelled.map(order => order._id));
    return {
      orders: orders.map(order => {
        const walletRefundedAmount = refundTotals.get(String(order._id));
        return walletRefundedAmount === undefined ? order : { ...order.toObject({ virtuals: true }), walletRefundedAmount };
      }),
      currentPage,
      totalPages: Math.ceil(totalOrders / limit),
      totalOrders,
      limit,
    };
  } catch (error) {
    logger.error("Failed to fetch user orders", {
      user,
      error: error.message,
    });
    throw error;
  }
}


//getorderFOr admin
static async getOrdersAdmin({ page, limit, search, status, payment }) {
  try {
    const query = { paymentStatus: { $ne: "pending" } };

    if (payment) query.paymentStatus = payment;
    if (status) query.orderStatus = status;

    if (search) {
      // escape special characters so typing "(" or "+" doesn't break the regex
      const safe = escapeRegex(search);

      const users = await User.find({
        $or: [
          { name: { $regex: safe, $options: "i" } },
          { email: { $regex: safe, $options: "i" } },
        ],
      }).select("_id");

      query.$or = [
        { user: { $in: users.map((u) => u._id) } },
        {
          $expr: {
            $regexMatch: {
              input: { $toString: "$_id" },
              regex: safe,
              options: "i",
            },
          },
        },
      ];
    }

    const orders = await Order.find(query)
      .populate("items.product")
      .populate("address")
      .populate("coupon")
      .populate("user")
      .populate('return')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const totalOrders = await Order.countDocuments(query);

    // stat cards (all orders, ignoring search / filters)
    const base = { paymentStatus: { $ne: "pending" } };
    const total = await Order.countDocuments(base);
    const confirmed = await Order.countDocuments({ ...base, orderStatus: "confirmed" });
    const shipped = await Order.countDocuments({ ...base, orderStatus: "shipped" });
    const delivered = await Order.countDocuments({ ...base, orderStatus: "delivered" });

    return {
      orders,
      currentPage: page,
      totalPages: Math.max(Math.ceil(totalOrders / limit), 1),
      totalOrders,
      stats: { total, confirmed, shipped, delivered },
    };
  } catch (error) {
    logger.error("Failed to fetch admin orders", {
      error: error.message,
    });
    throw error;
  }
}

//update order STatus
static async updateOrderStatus(orderId, status) {
  try {
    const dateKey = {
      confirmed: "confirmed",
      shipped: "shipped",
      out_for_delivery: "outForDelivery",
      delivered: "delivered",
      cancelled: "cancelled",
      return_requested: "returnRequested",
      returned: "returned",
    };

    // Validate status
    if (!Object.hasOwn(dateKey, status)) {
      throw new ValidationError("Invalid order status");
    }

    // Find order
    const order = await Order.findById(orderId);

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    // Prevent updating terminal statuses
    if (
      order.orderStatus === "delivered" ||
      order.orderStatus === "cancelled" ||
      order.orderStatus === "returned"
    ) {
      throw new ConflictError(`Order is already ${order.orderStatus}`);
    }

    // Update order status
    order.orderStatus = status;

    // Update corresponding tracking date
    order.trackingDates[dateKey[status]] = new Date();

    await order.save();

    return null;

  } catch (error) {
    logger.error("Failed to update order status", {
      error: error.message,
    });

    throw error;
  }
}


//cancel order 
static cancellationEligibility(order) {
  const eligible = order.orderStatus === "confirmed";
  return {
    eligible,
    reason: eligible ? null : order.orderStatus === "cancelled"
      ? "Order is already cancelled" : `Order cannot be cancelled once it is ${order.orderStatus}`,
    refund: eligible && fullOrderRefundsToWallet(order) && remainingRefund(order) > 0
      ? { method: "wallet", amount: remainingRefund(order) } : null,
  };
}

static async cancellationOrder(userId, orderId) {
  const order = await Order.findOne({ _id: orderId, user: userId })
    .select("items.product items.refund refundedAmount orderStatus paymentStatus paymentMethod totalAmount createdAt")
    .populate("items.product", "name").lean();
  if (!order) throw new NotFoundError("Order not found");
  return order;
}

static async cancelOrder(user, data, { source, expected } = {}) {
  const session = await mongoose.startSession();
  try {
    const { orderId, cancelReason } = data;

    if (!mongoose.isValidObjectId(orderId)) {
      throw new ValidationError("Invalid order");
    }
    if (!cancelReason || !cancelReason.trim()) {
      throw new ValidationError("Cancel reason is required");
    }

    let cancelledOrder;
    let releasedReservation;

    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new NotFoundError("Order not found");

      const userId = user._id || user;
      if (order.user.toString() !== userId.toString()) {
        throw new AuthenticationError("You are not allowed to cancel this order");
      }

      const eligibility = this.cancellationEligibility(order);
      if (!eligibility.eligible) throw new ConflictError(eligibility.reason);
      if (expected && (expected.amount !== order.totalAmount || expected.refund?.amount !== eligibility.refund?.amount)) {
        throw new ConflictError("The order terms changed. Request a new cancellation confirmation.");
      }

      // 1. Release stock
      const reservation = await StockReservation.findOneAndUpdate(
        { orderId: order._id, status: { $in: ["reserved", "confirmed"] } },
        { $set: { status: "released" } },
        { session, new: true }
      );

      if (reservation) {
        const stockOps = order.items.filter(item => item.status === "active").map((item) =>
          item.variantId
            ? {
                updateOne: {
                  filter: { _id: item.product },
                  update: { $inc: { "variants.$[v].stock": item.quantity } },
                  arrayFilters: [{ "v._id": item.variantId }],
                },
              }
            : {
                updateOne: {
                  filter: { _id: item.product },
                  update: { $inc: { stock: item.quantity } },
                },
              }
        );
        if (stockOps.length) await Product.bulkWrite(stockOps, { session });
      }

      // 2. Refund to wallet (only if already paid via wallet/razorpay)
      if (eligibility.refund) {
        const credits = await walletRefundTotals(order.user, [order._id], session);
        const alreadyCredited = credits.get(String(order._id)) ?? 0;
        const amount = Math.min(eligibility.refund.amount,
          Math.max(0, toPaise(order.totalAmount) - toPaise(alreadyCredited)) / 100);
        if (expected && expected.refund?.amount !== amount) {
          throw new ConflictError("The order terms changed. Request a new cancellation confirmation.");
        }
        if (amount > 0) {
          const credited = await WalletService.creditRefund({ userId: order.user, orderId: order._id, amount, session });
          if (!credited) throw new ConflictError("Refund for this order was already processed");
          order.cancelRefund = { amount, status: "completed", method: "wallet", refundedAt: new Date() };
        }
        order.paymentStatus = "refunded";
        order.refundedAmount = order.totalAmount;
      }

      // 3. Mark order cancelled
      order.orderStatus = "cancelled";
      order.cancelReason = cancelReason.trim();
      order.cancelledBy = "user";
      order.trackingDates.cancelled = new Date();
      await order.save({ session });

      cancelledOrder = order;
      releasedReservation = reservation;
    });

    if (releasedReservation) {
      await Promise.all([
        invalidateProducts(reservationProductIds(cancelledOrder.items)),
        removeReservationMirror(releasedReservation),
      ]);
    }
    logger.info("Order cancelled", { orderId, userId: user._id || user, ...(source && { source }) });
    return cancelledOrder;
  } catch (error) {
    logger.error("failed to cancel order", {
      orderId: data?.orderId,
      error: error.message,
      stack: error.stack,
    });
    throw error;
  } finally {
    await session.endSession();
  }
}





//cancel single item from order
static async cancelOrderItem(user, data) {
  const session = await mongoose.startSession();
  try {
    const { orderId, itemId, cancelReason } = data;

    if (!mongoose.isValidObjectId(orderId)) {
      throw new ValidationError("Invalid order");
    }
    if (!mongoose.isValidObjectId(itemId)) {
      throw new ValidationError("Invalid item");
    }
    if (!cancelReason || !cancelReason.trim()) {
      throw new ValidationError("Cancel reason is required");
    }

    let result;
    let stockChange;

    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new NotFoundError("Order not found");

      const userId = user._id || user;
      if (order.user.toString() !== userId.toString()) {
        throw new AuthenticationError("You are not allowed to cancel this order");
      }

      if (order.orderStatus === "cancelled") {
        throw new ConflictError("Order is already cancelled");
      }
      if (order.orderStatus !== "confirmed") {
        throw new ConflictError(
          `Order cannot be cancelled once it is ${order.orderStatus}`
        );
      }

      const item = order.items.id(itemId);
      if (!item) throw new NotFoundError("Item not found in this order");

      if (item.status !== "active") {
        throw new ConflictError(`Item is already ${item.status}`);
      }
      if (typeof item.finalAmount !== "number") {
        // old order created before per-item amounts existed
        throw new ConflictError("This order does not support item cancellation");
      }

      const isLastActiveItem =
        order.items.filter((i) => i.status === "active").length === 1;

      // 1. Release stock for this item only
      const reservation = await StockReservation.findOne({
        orderId: order._id,
        status: { $in: ["reserved", "confirmed"] },
      }).session(session);

      if (reservation) {
        const stockOp = item.variantId
          ? {
              updateOne: {
                filter: { _id: item.product },
                update: { $inc: { "variants.$[v].stock": item.quantity } },
                arrayFilters: [{ "v._id": item.variantId }],
              },
            }
          : {
              updateOne: {
                filter: { _id: item.product },
                update: { $inc: { stock: item.quantity } },
              },
            };
        await Product.bulkWrite([stockOp], { session });

        if (isLastActiveItem) {
          reservation.status = "released";
          await reservation.save({ session });
        }
      }

      // 2. Refund this item's final amount to wallet
      const needsRefund =
        ["paid", "partially_refunded"].includes(order.paymentStatus) &&
        ["wallet", "razorpay"].includes(order.paymentMethod);

      let refundAmount = 0;

      if (needsRefund) {
        refundAmount = item.finalAmount;

        const credits = await walletRefundTotals(order.user, [order._id], session);
        const newRefunded = Math.max(toPaise(order.refundedAmount), recordedItemRefund(order),
          toPaise(credits.get(String(order._id)))) + toPaise(refundAmount);
        if (newRefunded > toPaise(order.totalAmount)) {
          throw new ConflictError("Refund exceeds the amount paid for this order");
        }

        if (refundAmount > 0) {
          const credited = await WalletService.creditRefund({
            userId: order.user,
            orderId: order._id,
            itemId: item._id,
            amount: refundAmount,
            session,
          });

          if (!credited) {
            throw new ConflictError("Refund for this item was already processed");
          }
        }

        order.refundedAmount = newRefunded / 100;
        item.refund = {
          amount: refundAmount,
          status: "completed",
          refundedAt: new Date(),
        };
        order.paymentStatus = isLastActiveItem ? "refunded" : "partially_refunded";
      }

      // 3. Mark the item cancelled
      item.status = "cancelled";
      item.cancelReason = cancelReason.trim();
      item.cancelledBy = "user";
      item.cancelledAt = new Date();

      // 4. If nothing is left, the whole order is cancelled
      if (isLastActiveItem) {
        order.orderStatus = "cancelled";
        order.cancelReason = cancelReason.trim();
        order.cancelledBy = "user";
        order.trackingDates.cancelled = new Date();
      }

      await order.save({ session });

      stockChange = reservation ? { reservation, item } : null;
      result = {
        order,
        itemId: item._id,
        refundedAmount: refundAmount,
        orderCancelled: isLastActiveItem,
      };
    });

    if (stockChange) {
      const { reservation, item } = stockChange;
      const productId = String(item.product);
      const stillReserved = result.order.items.some(
        entry => entry.status === "active" && String(entry.product) === productId
      );
      await Promise.all([
        invalidateProducts([productId]),
        !stillReserved && removeReservationMirror(reservation, [item]),
      ]);
    }
    logger.info("Order item cancelled", {
      orderId,
      itemId,
      userId: user._id || user,
      refundedAmount: result.refundedAmount,
      orderCancelled: result.orderCancelled,
    });
    return result;
  } catch (error) {
    logger.error("failed to cancel order item", {
      orderId: data?.orderId,
      itemId: data?.itemId,
      error: error.message,
      stack: error.stack,
    });
    throw error;
  } finally {
    await session.endSession();
  }
}

}








module.exports = OrderService