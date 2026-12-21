const Address = require("../models/Address");
const { normalizePhone } = require("../utils/phone");
const Order = require("../models/Order");
const {
  NotFoundError,
  ValidationError,
  ConflictError,
  AuthenticationError,
  ErrorUtils,
  ServiceUnavailableError,
} = require("../utils/errors");
const logger = require("../utils/logger");
const config = require('../config/config')
const razorpay = require("../config/razorpay");
const crypto = require("crypto");
const User = require('../models/User')
const Mail = require('../utils/mail');
const { removeReservationMirror } = require("../src/redis");
const StockReservation = require("../models/StockReservation");
const CartService = require("./cartService");
const { Coupon, CouponRedemption } = require('../models/Coupon')
const Refund = require('../models/Return')
const mongoose = require('mongoose')
const Wallet = require('../models/Wallet')



async function callRazorpay(operation) {
  try {
    return await operation();
  } catch (error) {
    throw ServiceUnavailableError.fromProvider("Razorpay", error);
  }
}

function isCapturedForOrder(payment, order) {
  return payment.status === "captured" && payment.order_id === order.razorpayOrderId &&
    payment.currency === "INR" && payment.amount === Math.round(order.totalAmount * 100);
}

// A retry reuses the provider order. Failures predating that retry cannot unlock it.
function confirmedFailure(order, items) {
  return Array.isArray(items) && items.length > order.razorpayFailureCount &&
    items.every(p => p.id && p.status === "failed" && p.order_id === order.razorpayOrderId &&
      p.currency === "INR" && p.amount === Math.round(order.totalAmount * 100));
}

async function alternativeFilter(order) {
  if (!order?.razorpayOrderId) return { razorpayOrderId: null };
  const payments = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
  if (!confirmedFailure(order, payments.items)) {
    throw new ConflictError("The previous Razorpay payment is unresolved.");
  }
  return { razorpayOrderId: order.razorpayOrderId, __v: order.__v, totalAmount: order.totalAmount };
}

function checkReservation(order, reservation) {
  if (!reservation || reservation.totalAmount !== order.totalAmount || !(order.totalAmount > 0) ||
      reservation.items.length !== order.items.length || order.items.some((item, i) => {
        const held = reservation.items[i];
        return !held.product.equals(item.product) || String(held.variantId) !== String(item.variantId) ||
          held.quantity !== item.quantity || item.status !== "active";
      })) throw new ValidationError("Stock reservation expired or changed. Return to checkout.");
}

class PaymentService{


static async createCouponRedemption(order, session) {
  if (!order.coupon) return;

  const result = await CouponRedemption.updateOne(
    { coupon: order.coupon, user: order.user, order: order._id },
    {
      $setOnInsert: {
        coupon: order.coupon,
        user: order.user,
        order: order._id,
        discountAmount: order.discountAmount ?? 0,
      },
    },
    { upsert: true, session }
  );

  // count the coupon only the first time this order's redemption is created
  if (result.upsertedCount > 0) {
    await Coupon.updateOne(
      { _id: order.coupon._id || order.coupon },
      { $inc: { usedCount: 1 } },
      { session }
    );
  }
}

// A cancellation must never see a confirmed order before its redemption exists.
static async confirmWithCoupon(order, filter, update, options) {
  if (!order.coupon) return Order.findOneAndUpdate(filter, update, options);
  return mongoose.connection.transaction(async session => {
    const confirmed = await Order.findOneAndUpdate(filter, update, { ...options, session });
    if (confirmed) await PaymentService.createCouponRedemption(confirmed, session);
    return confirmed;
  });
}

// mark an order as paid through Razorpay and run all the follow-up work
static async finalizeRazorpayPayment(order, razorpayPaymentId) {
  const now = new Date();
  const paid = await PaymentService.confirmWithCoupon(order, {
    _id: order._id,
    orderStatus: "payment_pending",
    paymentStatus: { $in: ["pending", "failed"] },
    razorpayOrderId: order.razorpayOrderId,
  }, { $set: {
    paymentStatus: "paid",
    paymentMethod: "razorpay",
    razorpay_payment_id: razorpayPaymentId,
    orderDate: now,
    orderStatus: "confirmed",
    "trackingDates.confirmed": now,
  } }, { returnDocument: "after" });

  if (!paid) {
    const existing = await Order.findById(order._id);
    if (existing?.paymentStatus === "paid" && existing.razorpay_payment_id === razorpayPaymentId) {
      return existing;
    }
    throw new ConflictError("Order can no longer accept this payment");
  }

  const reservation = await StockReservation.findOneAndDelete({
    user: order.user,
    orderId: order._id,
  });
  await removeReservationMirror(reservation);

  if (!order.isBuyNow) {
    await CartService.deleteCart(order.user);
  }

  return paid;
}

// cancel an unpaid order whose stock reservation is gone
static async cancelExpiredOrder(order) {
  if (order.orderStatus === "cancelled") return;

  order.orderStatus = "cancelled";
  order.cancelReason =
    order.paymentStatus === "failed"
      ? "Payment failed and stock reservation expired"
      : "Stock reservation expired";
  order.cancelledBy = "system";
  order.trackingDates.cancelled = new Date();
  await Order.updateOne({ _id: order._id, orderStatus: "payment_pending",
    paymentStatus: { $in: ["pending", "failed"] },
  }, { $set: {
    orderStatus: order.orderStatus, cancelReason: order.cancelReason, cancelledBy: order.cancelledBy,
    "trackingDates.cancelled": order.trackingDates.cancelled,
  } });
}


//razorpayservice
static async razorpayService(orderId, userId = null) {
  try {
    const order = await Order.findById(orderId);

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    if (userId && order.user.toString() !== userId.toString()) {
      throw new NotFoundError("Order not found");
    }

    // Check if order is already paid
    if (order.paymentStatus === "paid") {
      return {
        isPaid: true,
        orderId: order._id,
        message: "Order is already paid",
      };
    }

    // Check if order is cancelled
    if (order.orderStatus === "cancelled") {
      throw new ValidationError(
        order.cancelReason || "This order has been cancelled"
      );
    }

    if (order.orderStatus !== "payment_pending") throw new ConflictError("Order is already placed");
    let failureCount = 0;
    // Reconcile with Razorpay in case payment was already captured (Scenario 8)
    if (order.razorpayOrderId) {
      try {
        const payments = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
        const capturedPayment = payments.items?.find(payment => isCapturedForOrder(payment, order));
        if (capturedPayment) {
          await PaymentService.finalizeRazorpayPayment(order, capturedPayment.id);

          logger.info(`Auto-reconciled captured payment for order ${order._id}`);
          return {
            isPaid: true,
            orderId: order._id,
            message: "Payment already completed successfully",
          };
        }
        failureCount = payments.items?.length;
        if (!Array.isArray(payments.items) || payments.items.some(payment => payment.status !== "failed")) {
          throw new ConflictError("A Razorpay payment is still being checked.");
        }
      } catch (checkErr) {
        if (checkErr instanceof ConflictError) throw checkErr;
        throw new ConflictError("Could not confirm the previous Razorpay attempt. Check your orders before retrying.");
      }
    }

    // Validate stock reservation
    const reservation = await StockReservation.findOne({
      orderId: order._id,
      status: "reserved",
      expiresAt: { $gt: new Date() },
    });

    if (!reservation) {
      if (order.paymentStatus !== "paid") {
        await PaymentService.cancelExpiredOrder(order);
      }
      throw new ConflictError(
        "Stock reservation has expired. Please return to checkout to initiate a fresh reservation."
      );
    }

    const address = order.deliveryAddress ?? await Address.findOne({ _id: order.address, user: order.user });
    if (!address || !normalizePhone(address.phone, address.country)) {
      throw new ValidationError("Update the delivery address with a valid phone number before paying.");
    }

    if (order.razorpayOrderId) {
      const retry = await Order.updateOne({
        _id: order._id, orderStatus: "payment_pending", paymentStatus: { $in: ["pending", "failed"] },
        razorpayOrderId: order.razorpayOrderId, __v: order.__v,
      }, { $inc: { __v: 1 }, $set: { razorpayFailureCount: failureCount, paymentStatus: "pending" } });
      if (!retry.modifiedCount) throw new ConflictError("Payment changed. Refresh before retrying.");
      return {
        razorpayOrderId: order.razorpayOrderId,
        amount: Math.round(order.totalAmount * 100),
        currency: "INR",
        keyId: config.RazorPay.api_key,
        orderId: order._id,
        expiresAt: reservation.expiresAt,
      };
    }

    const claim = await Order.updateOne({
      _id: order._id, razorpayOrderId: null, razorpayCreating: { $ne: true },
      orderStatus: "payment_pending", paymentStatus: { $in: ["pending", "failed"] },
    }, { $set: { razorpayCreating: true } });
    if (!claim.modifiedCount) throw new ConflictError("This order's payment is already being processed.");

    let razorpayOrder;
    try {
      razorpayOrder = await callRazorpay(() => razorpay.orders.create({
        amount: Math.round(order.totalAmount * 100),
        currency: "INR",
        receipt: `nexora_${order._id}`,
      }));
      await Order.updateOne({ _id: order._id }, {
        $set: { razorpayOrderId: razorpayOrder.id, paymentMethod: "razorpay", razorpayCreating: false },
      });
    } finally {
      if (!razorpayOrder) await Order.updateOne({ _id: order._id }, { $set: { razorpayCreating: false } });
    }

    return {
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      keyId: config.RazorPay.api_key,
      orderId: order._id,
      expiresAt: reservation.expiresAt,
    };
  } catch (error) {
    logger.debug("Razorpay checkout could not be opened", { code: ErrorUtils.normalize(error).code });
    throw error;
  }
}



//verifyPayment
static async verifyPayment(user, data) {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderId,
    } = data;

    if (!razorpay_order_id || !razorpay_payment_id) {
      throw new ValidationError("Missing payment verification parameters");
    }

    const order = await Order.findOne({
      razorpayOrderId: razorpay_order_id,
      user,
    });

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    if (orderId && String(order._id) !== orderId.toLowerCase()) {
      throw new ValidationError("Razorpay order does not match the checkout order");
    }

    // Handle repeated verification requests (idempotent)
    if (order.paymentStatus === "paid") {
      return await Order.getCart({
        _id: order._id,
        user,
      });
    }

    // 1. Verify Razorpay cryptographic HMAC signature
    if (razorpay_signature) {
      const generated_signature = crypto
        .createHmac("sha256", config.RazorPay.api_secret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");

      if (generated_signature !== razorpay_signature) {
        throw new ValidationError("Payment signature verification failed");
      }
    }

    // 2. Verify actual payment status with Razorpay (source of truth)
    const payment = await callRazorpay(() => razorpay.payments.fetch(razorpay_payment_id));

    if (
      payment.order_id !== razorpay_order_id ||
      payment.status !== "captured"
    ) {
      throw new ValidationError(
        "Payment has not been captured"
      );
    }

    // 3. Amount verification
    const expectedAmount = Math.round(order.totalAmount * 100);
    if (payment.amount !== expectedAmount) {
      throw new ValidationError("Payment amount mismatch");
    }

    // Mark paid + confirm order, delete reservation, clear cart, redeem coupon
    await PaymentService.finalizeRazorpayPayment(order, razorpay_payment_id);

    logger.info("Razorpay payment verified successfully");

    // Return populated order
    return await Order.getCart({
      _id: order._id,
      user,
    });

  } catch (error) {
    logger.error("Failed to verify payment", { code: ErrorUtils.normalize(error).code });
    throw error;
  }
}



// recordPaymentFailure
static async recordPaymentFailure(userId, data) {
  try {
    const { orderId, razorpayOrderId } = data || {};

    const query = { user: userId };
    if (orderId && mongoose.isValidObjectId(orderId)) {
      query._id = orderId;
    } else if (razorpayOrderId) {
      query.razorpayOrderId = razorpayOrderId;
    } else {
      throw new ValidationError("Order identifier required");
    }

    const order = await Order.findOne(query);
    if (!order) {
      throw new NotFoundError("Order not found");
    }

    // Never downgrade an already paid order
    if (order.paymentStatus === "paid") {
      return { isPaid: true, orderId: order._id };
    }

    // Safety reconciliation check (Scenario 8)
    if (razorpayOrderId && razorpayOrderId !== order.razorpayOrderId) {
      throw new ValidationError("Razorpay order does not match the checkout order");
    }
    const effectiveRazorpayOrderId = order.razorpayOrderId;
    if (!effectiveRazorpayOrderId) throw new ConflictError("No Razorpay payment was started.");
    const payments = await callRazorpay(() => razorpay.orders.fetchPayments(effectiveRazorpayOrderId));
    const captured = payments.items?.find(payment => isCapturedForOrder(payment, order));
    if (captured) {
      await PaymentService.finalizeRazorpayPayment(order, captured.id);

      logger.info(`Auto-reconciled captured payment during failure recording: ${order._id}`);
      return { isPaid: true, orderId: order._id };
    }
    if (!confirmedFailure(order, payments.items)) throw new ConflictError("Payment is unresolved.");

    // Mark paymentStatus as failed. orderStatus stays "payment_pending" and
    // the StockReservation is kept, so the user can retry the payment
    const result = await Order.updateOne({
      _id: order._id, __v: order.__v, orderStatus: "payment_pending", paymentStatus: { $in: ["pending", "failed"] },
    }, { $set: { paymentStatus: "failed" } });
    if (!result.matchedCount) {
      const current = await Order.findById(order._id);
      return { isPaid: current?.paymentStatus === "paid", orderId: order._id };
    }

    return {
      isPaid: false,
      paymentStatus: "failed",
      orderStatus: order.orderStatus,
      orderId: order._id,
    };
  } catch (error) {
    logger.debug("Razorpay failure status could not be recorded", { code: ErrorUtils.normalize(error).code });
    throw error;
  }
}



// getPaymentStatus
static async getPaymentStatus(userId, orderId) {
  try {
    if (!mongoose.isValidObjectId(orderId)) {
      throw new ValidationError("Invalid order ID");
    }

    const order = await Order.findOne({ _id: orderId, user: userId })
      .select("+razorpayCreating")
      .populate("items.product", "name images color size variants")
      .populate("address")
      .populate("coupon");

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    // 1. If already marked paid
    if (order.orderStatus !== "payment_pending") {
      return {
        status: order.paymentStatus,
        isPaid: order.paymentStatus === "paid",
        orderStatus: order.orderStatus,
        reservationValid: false,
        expiresAt: null,
        order,
      };
    }

    // 2. Auto-reconcile with Razorpay (Scenario 8)
    let canSwitchPayment = false;
    let retrySafe = !order.razorpayCreating;
    if (order.razorpayOrderId) {
      try {
        const payments = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
        const captured = payments.items?.find(payment => isCapturedForOrder(payment, order));
        canSwitchPayment = confirmedFailure(order, payments.items);
        retrySafe = Array.isArray(payments.items) && payments.items.every(payment => payment.status === "failed");
        if (captured) {
          const paid = await PaymentService.finalizeRazorpayPayment(order, captured.id);
          order.paymentStatus = paid.paymentStatus;
          order.orderStatus = paid.orderStatus;

          logger.info(`Auto-reconciled captured payment during getPaymentStatus: ${order._id}`);
          return {
            status: "paid",
            isPaid: true,
            orderStatus: order.orderStatus,
            reservationValid: false,
            expiresAt: null,
            order,
          };
        }
      } catch (err) {
        retrySafe = false;
        logger.warn("Could not check Razorpay payments during getPaymentStatus", { code: ErrorUtils.normalize(err).code });
      }
    }

    if (canSwitchPayment && order.paymentStatus === "pending") {
      const failed = await Order.updateOne({
        _id: order._id, __v: order.__v, orderStatus: "payment_pending", paymentStatus: "pending",
        razorpayOrderId: order.razorpayOrderId,
      }, { $set: { paymentStatus: "failed" } });
      if (failed.modifiedCount) order.paymentStatus = "failed";
      else canSwitchPayment = retrySafe = false;
    }

    // 3. Check stock reservation
    const reservation = await StockReservation.findOne({
      orderId: order._id,
      user: userId,
      status: "reserved",
    });

    const isReservationValid = Boolean(
      reservation && new Date(reservation.expiresAt) > new Date()
    );

    if (!isReservationValid && retrySafe && order.paymentStatus !== "paid") {
      await PaymentService.cancelExpiredOrder(order);
    }

    return {
      status: order.paymentStatus,
      isPaid: false,
      orderStatus: order.orderStatus,
      reservationValid: isReservationValid,
      retrySafe,
      canSwitchPayment: isReservationValid && canSwitchPayment,
      expiresAt: isReservationValid ? reservation.expiresAt : null,
      order,
      amount: Math.round(order.totalAmount * 100),
      currency: "INR",
      keyId: config.RazorPay.api_key,
      razorpayOrderId: order.razorpayOrderId,
      cancelReason: order.cancelReason,
    };
  } catch (error) {
    logger.error("Failed to get payment status", { code: ErrorUtils.normalize(error).code });
    throw error;
  }
}




//cod verify
static async SendCodOtp(userId, orderId) {
  try {
    const user = await User.findById(userId);

    if (!user) {
      throw new AuthenticationError("user not found");
    }

    const order = await Order.findById(orderId, "+otp +otpExpiry +otpAttempts");

    if (!order) {
      throw new NotFoundError("order not found");
    }


    if (order.user.toString() !== userId.toString()) {
      throw new NotFoundError("order not found");
    }

    // an order that is already placed or cancelled can't be placed again
    if (order.paymentStatus === "paid" || order.paymentStatus === "cod") {
      throw new ValidationError("This order is already placed");
    }

    if (order.orderStatus === "cancelled") {
      throw new ValidationError(
        order.cancelReason || "This order has been cancelled"
      );
    }



    await alternativeFilter(order);
    const active = order.otpExpiry > new Date();
    if (active && order.otpAttempts >= config.otp.attempts) throw new ValidationError("Wait for the code to expire.");
    const otp = Mail.generateOTP("cod:" + order.id, order.otp);
    await Mail.sendCodConfirmationOtpEmail(user.email, otp, user.name, orderId);
    const saved = await Order.updateOne({
      _id: orderId, user: userId, orderStatus: "payment_pending", otp: order.otp,
      ...(active && { otpAttempts: { $lt: config.otp.attempts } }),
      paymentStatus: { $in: ["pending", "failed"] },
    }, { $set: { otp: Mail.otpHash("cod:" + order.id, otp), otpExpiry: new Date(Date.now() + 5 * 60 * 1000),
      ...(!active && { otpAttempts: 0 }), otpVerified: false } });
    if (!saved.matchedCount) throw new ConflictError("Order is no longer payable");

    logger.info("COD confirmation OTP sent");
    return user.email;
  } catch (error) {
    logger.error("Failed to send COD OTP");
    throw error;
  }
}


static async verifyCodOtp(userId, data) {
  try {
    const { orderId, otp } = data;
    const MAX_ATTEMPTS = config.otp.attempts;
    const submittedOtp = Mail.otpHash("cod:" + String(orderId).toLowerCase(), String(otp));

    // 1. Find order and validate ownership
    const order = await Order.findOne({
      _id: orderId,
      user: userId,
    }, "+otp +otpExpiry +otpAttempts +otpVerified");

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    // 2. Validate order + OTP state
    if (order.paymentStatus === "paid" || order.paymentStatus === "cod") {
      throw new ValidationError("This order is already placed");
    }

    if (order.orderStatus === "cancelled") {
      throw new ValidationError(
        order.cancelReason || "This order has been cancelled"
      );
    }

    if (order.otpVerified) {
      throw new ValidationError("OTP already verified");
    }

    if (!order.otp || !order.otpExpiry) {
      throw new ValidationError("OTP is invalid or unavailable");
    }

    if (order.otpExpiry <= new Date()) {
      throw new ValidationError("OTP expired");
    }

    if (order.otpAttempts >= MAX_ATTEMPTS) {
      throw new ValidationError("Maximum OTP attempts exceeded");
    }

    const guard = await alternativeFilter(order);
    const { verifiedOrder, reservation } = await mongoose.connection.transaction(async session => {
      const verifiedOrder = await Order.findOneAndUpdate({
        _id: orderId, user: userId, otp: submittedOtp, otpExpiry: { $gt: new Date() },
        otpAttempts: { $lt: MAX_ATTEMPTS }, otpVerified: false,
        paymentStatus: { $in: ["pending", "failed"] }, ...guard,
        razorpayCreating: { $ne: true }, orderStatus: "payment_pending",
      }, { $set: {
        otp: null, otpExpiry: null, otpVerified: true, paymentMethod: "cod",
        paymentStatus: "cod", orderStatus: "confirmed", "trackingDates.confirmed": new Date(),
      } }, { returnDocument: "after", runValidators: true, session });
      if (!verifiedOrder) return {};
      const reservation = await StockReservation.findOneAndDelete({
        user: userId, orderId, status: "reserved", expiresAt: { $gt: new Date() },
      }, { session });
      checkReservation(verifiedOrder, reservation);
      await PaymentService.createCouponRedemption(verifiedOrder, session);
      return { verifiedOrder, reservation };
    });

    if (verifiedOrder) {
      await removeReservationMirror(reservation);

      // Clear cart (preserve for Buy Now)
      if (!verifiedOrder.isBuyNow) {
        await CartService.deleteCart(userId);
      }

      // Return populated order
      return await Order.getCart({
        _id: verifiedOrder._id,
        user: userId,
      });
    }

    // 3. Increment attempts for incorrect OTP
    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: orderId,
        user: userId,
        otp: { $eq: order.otp, $ne: submittedOtp },
        otpExpiry: { $gt: new Date() },
        otpAttempts: { $lt: MAX_ATTEMPTS },
        otpVerified: false,
      },
      {
        $inc: {
          otpAttempts: 1,
        },
      },
      {
        select: "+otpAttempts",
        new: true,
      }
    );

    if (updatedOrder) {
      const remainingAttempts =
        MAX_ATTEMPTS - updatedOrder.otpAttempts;

      throw new ValidationError(
        `Incorrect OTP. ${remainingAttempts} attempts remaining`
      );
    }

    // 4. Recheck OTP state
    const latestOrder = await Order.findOne({
      _id: orderId,
      user: userId,
    }, "+otp +otpExpiry +otpAttempts +otpVerified");

    if (!latestOrder) {
      throw new NotFoundError("Order not found");
    }

    if (latestOrder.otpVerified) {
      throw new ValidationError("OTP already verified");
    }

    if (!latestOrder.otp || !latestOrder.otpExpiry) {
      throw new ValidationError("OTP is invalid or unavailable");
    }

    if (latestOrder.otpExpiry <= new Date()) {
      throw new ValidationError("OTP expired");
    }

    if (latestOrder.otpAttempts >= MAX_ATTEMPTS) {
      throw new ValidationError("Maximum OTP attempts exceeded");
    }

    throw new ValidationError(
      "OTP verification failed. Please try again."
    );

  } catch (error) {
    logger.error("COD OTP verification failed", { code: ErrorUtils.normalize(error).code });
    throw error;
  }
}



//paybywallet
static async PayByWallet(user, data) {
  const session = await mongoose.startSession();
  try {
    const { orderId } = data;

    if (!mongoose.isValidObjectId(orderId)) {
      throw new ValidationError("Invalid order");
    }

    const candidate = await Order.findOne({ _id: orderId, user, orderStatus: "payment_pending" });
    const guard = await alternativeFilter(candidate);
    let paidOrder;
    let reservation;

    await session.withTransaction(async () => {
      reservation = null;

      // "failed" is payable too: the user may switch to wallet after a
      // failed Razorpay attempt
      const order = await Order.findOneAndUpdate(
        {
          _id: orderId,
          user,
          paymentStatus: { $in: ["pending", "failed"] },
          ...guard,
          razorpayCreating: { $ne: true },
          orderStatus: "payment_pending",
        },
        {
          $set: {
            paymentStatus: "paid",
            paymentMethod: "wallet",
            orderStatus: "confirmed",
            orderDate: new Date(),
            "trackingDates.confirmed": new Date(),
          },
        },
        { new: true, session }
      );

      if (!order) {
        const existing = await Order.findOne({ _id: orderId, user }).session(session);
        if (!existing) throw new NotFoundError("Order not found");

        if (existing.paymentStatus === "paid") {
          paidOrder = existing;
          return;
        }

        if (existing.orderStatus === "cancelled") {
          throw new ValidationError(
            existing.cancelReason || "This order has been cancelled"
          );
        }

        throw new ValidationError("Order is not payable");
      }


      const wallet = await Wallet.findOne({ user }).session(session);
      if (!wallet) {
        throw new ValidationError("Wallet balance is unavailable. Choose another payment method");
      }


      if (wallet.balance < order.totalAmount) {
        throw new ValidationError("Insufficient wallet balance");
      }


      const debited = await Wallet.findOneAndUpdate(
        { user, balance: { $gte: order.totalAmount } },
        {
          $inc: { balance: -order.totalAmount },
          $push: {
            transactions: {
              type: "debit",
              reason: "order_payment",
              amount: order.totalAmount,
              order: order._id,
            },
          },
        },
        { new: true, session }
      );

      if (!debited) throw new ValidationError("Insufficient wallet balance");


      reservation = await StockReservation.findOneAndDelete(
        { user, orderId: order._id, status: "reserved", expiresAt: { $gt: new Date() } },
        { session }
      );


      checkReservation(order, reservation);
      if (!order.isBuyNow) await CartService.deleteCart(user, session);

      await PaymentService.createCouponRedemption(order, session);

      paidOrder = order;
    });


    await removeReservationMirror(reservation);

    logger.info(`Order ${paidOrder._id} paid by wallet for user ${user}`);

    // 8. Return populated order
    return await Order.getCart({ _id: paidOrder._id, user });
  } catch (error) {
    logger.error("Wallet payment failed", { code: ErrorUtils.normalize(error).code });
    throw error;
  } finally {
    await session.endSession();
  }
}






}

module.exports = PaymentService