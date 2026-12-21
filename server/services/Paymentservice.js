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
  return allFailed(order, items) && items.length > order.razorpayFailureCount;
}

function allFailed(order, items) {
  return Array.isArray(items) &&
    new Set(items.map(p => p.id)).size === items.length &&
    items.every(p => p.id && p.status === "failed" && p.order_id === order.razorpayOrderId &&
      p.currency === "INR" && p.amount === Math.round(order.totalAmount * 100));
}

async function alternativeFilter(order) {
  if (!order?.razorpayOrderId) return { razorpayOrderId: null };
  const payments = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
  await PaymentService.reconcileCaptures(order, payments.items);
  if (!confirmedFailure(order, payments.items)) {
    throw new ConflictError("The previous Razorpay payment is unresolved.");
  }
  return { razorpayOrderId: order.razorpayOrderId, __v: order.__v, totalAmount: order.totalAmount };
}

const { SourceRefund } = require("../models/Razorpay");

const payableFilter = () => ({
  orderStatus: "payment_pending", paymentStatus: { $in: ["pending", "failed"] },
});
const isPayable = order => order.orderStatus === "payment_pending" &&
  ["pending", "failed"].includes(order.paymentStatus);

function markFailed(order) {
  return Order.updateOne({
    _id: order._id, __v: order.__v, ...payableFilter(), paymentStatus: "pending",
    razorpayOrderId: order.razorpayOrderId, razorpayCreating: { $ne: true },
  }, { $set: { paymentStatus: "failed" } });
}

function validReservation(order, reservation) {
  return Boolean(reservation && reservation.status === "reserved" && reservation.expiresAt > new Date() &&
    reservation.user.equals(order.user) && reservation.orderId.equals(order._id) &&
    String(reservation.coupon ?? "") === String(order.coupon?._id ?? order.coupon ?? "") &&
    reservation.totalAmount === order.totalAmount && order.totalAmount > 0 &&
    order.items.length && reservation.items.length === order.items.length && order.items.every((item, i) => {
      const held = reservation.items[i];
      return held.product.equals(item.product?._id ?? item.product) && String(held.variantId) === String(item.variantId) &&
        Number.isSafeInteger(item.quantity) && item.quantity > 0 && held.quantity === item.quantity && item.status === "active";
    }));
}

async function consumeReservation(order, session) {
  const reservation = await StockReservation.findOneAndDelete({
    user: order.user, orderId: order._id, status: "reserved", expiresAt: { $gt: new Date() },
  }, { session });
  if (!validReservation(order, reservation)) throw new ValidationError("Stock reservation expired or changed. Return to checkout.");
  return reservation;
}

function validSignature(expected, supplied) {
  return typeof supplied === "string" && /^[a-fA-F0-9]{64}$/.test(supplied) &&
    crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(supplied, "hex"));
}

class PaymentService{
static validSignature = validSignature;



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

// All callers supply a provider response, never the browser's payment object.
static async finalizeRazorpayPayment(order, payment) {
  if (!payment?.id || !order.razorpayOrderId || payment.order_id !== order.razorpayOrderId ||
      payment.status !== "captured" || payment.captured === false ||
      !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || !payment.currency) {
    throw new ValidationError("Invalid provider capture");
  }
  const result = await mongoose.connection.transaction(async session => {
    const current = await Order.findOne({ _id: order._id, razorpayOrderId: payment.order_id }).session(session);
    if (!current) throw new ConflictError("Payment does not belong to this order");
    // A normal cancellation may already have refunded this winning payment to the wallet.
    if (current.razorpay_payment_id === payment.id) {
      if (current.orderStatus === "cancelled" || current.orderStatus === "returned") return {};
      return { paid: current };
    }
    if (await SourceRefund.exists({ _id: payment.id }).session(session)) return {};
    // Older paid records may lack the original payment ID. Never issue a second
    // credit when we cannot distinguish that payment from an extra capture.
    const ambiguous = !current.razorpay_payment_id && current.paymentMethod === "razorpay" &&
      ["paid", "partially_refunded", "refunded"].includes(current.paymentStatus);
    const payable = isPayable(current);
    const hold = payable && await StockReservation.findOne({
      orderId: current._id, user: current.user, status: "reserved",
    }).session(session);
    const valid = validReservation(current, hold);
    const matches = isCapturedForOrder(payment, current);
    if (!valid || !matches || current.razorpay_payment_id) {
      const reason = ambiguous ? "missing_original_id" :
        !payable ? "finalized" : !valid ? "reservation" : "amount_or_currency";
      await SourceRefund.updateOne({ _id: payment.id, order: current._id }, { $setOnInsert: {
        order: current._id, amount: payment.amount, currency: payment.currency, reason,
        status: ambiguous ? "review" : "queued", nextCheck: ambiguous ? null : new Date(),
      } }, { upsert: true, session });
      if (payable) await PaymentService.cancelExpiredOrder(current, session,
        valid ? "Payment amount or currency mismatch" : undefined);
      return {};
    }
    const reservation = await consumeReservation(current, session);
    const now = new Date();
    const paid = await Order.findOneAndUpdate({
      _id: current._id, ...payableFilter(), razorpayOrderId: payment.order_id, razorpay_payment_id: null,
    }, { $set: {
      paymentStatus: "paid", paymentMethod: "razorpay", razorpay_payment_id: payment.id,
      orderDate: now, orderStatus: "confirmed", "trackingDates.confirmed": now,
    } }, { returnDocument: "after", session });
    if (!paid) throw new ConflictError("Payment state changed");
    await PaymentService.createCouponRedemption(paid, session);
    if (!paid.isBuyNow) await CartService.deleteCart(paid.user, session);
    return { paid, reservation };
  });
  if (result.reservation) await removeReservationMirror(result.reservation);
  if (!result.paid || !["paid", "partially_refunded"].includes(result.paid.paymentStatus)) {
    throw new ConflictError("Order cannot accept this payment. Check your orders and refund status.");
  }
  return result.paid;
}

// Process every capture, including additional charges on the same provider order.
static async reconcileCaptures(order, items) {
  let winner;
  for (const payment of items || []) {
    if (payment.status !== "captured") continue;
    try {
      winner = await PaymentService.finalizeRazorpayPayment(order, payment);
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
      const current = await Order.findById(order._id);
      if (current?.razorpay_payment_id !== payment.id &&
          !await SourceRefund.exists({ _id: payment.id, order: order._id })) throw error;
    }
  }
  return winner;
}

static async reconcileOrder(order, failedId) {
  const { items } = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
  if (!Array.isArray(items)) throw new ValidationError("Invalid payment response");
  await PaymentService.reconcileCaptures(order, items);
  if (failedId && !items.some(item => item.id === failedId)) throw new ConflictError("Payment not visible yet");
  if (isPayable(order) && !items.some(item => item.status === "captured")) {
    const hold = await StockReservation.findOne({ user: order.user, orderId: order._id, status: "reserved" });
    if (!validReservation(order, hold)) await PaymentService.cancelExpiredOrder(order);
    else if (confirmedFailure(order, items)) await markFailed(order);
  }
  return items;
}

// cancel an unpaid order whose stock reservation is gone
static async cancelExpiredOrder(order, session, reason) {
  if (order.orderStatus === "cancelled") return;

  order.orderStatus = "cancelled";
  order.cancelReason = reason || (order.paymentStatus === "failed"
    ? "Payment failed and stock reservation expired" : "Stock reservation expired");
  order.cancelledBy = "system";
  order.trackingDates.cancelled = new Date();
  await Order.updateOne({ _id: order._id, orderStatus: "payment_pending",
    paymentStatus: { $in: ["pending", "failed"] },
  }, { $set: {
    orderStatus: order.orderStatus, cancelReason: order.cancelReason, cancelledBy: order.cancelledBy,
    "trackingDates.cancelled": order.trackingDates.cancelled,
  } }, { session });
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

    if (!isPayable(order)) throw new ConflictError("Order is already placed");
    let failureCount = 0;
    // Reconcile with Razorpay in case payment was already captured (Scenario 8)
    if (order.razorpayOrderId) {
      try {
        const payments = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
        const capturedPayment = await PaymentService.reconcileCaptures(order, payments.items);
        if (capturedPayment) {
          logger.info(`Auto-reconciled captured payment for order ${order._id}`);
          return {
            isPaid: true,
            orderId: order._id,
            message: "Payment already completed successfully",
          };
        }
        failureCount = payments.items?.length;
        if (!Array.isArray(payments.items) || (payments.items.length && !allFailed(order, payments.items))) {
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

    if (!validReservation(order, reservation)) {
      if (isPayable(order)) {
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
        _id: order._id, ...payableFilter(),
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
      ...payableFilter(),
    }, { $set: { razorpayCreating: true } });
    if (!claim.modifiedCount) throw new ConflictError("This order's payment is already being processed.");

    let razorpayOrder;
    try {
      razorpayOrder = await callRazorpay(() => razorpay.orders.create({
        amount: Math.round(order.totalAmount * 100),
        currency: "INR",
        receipt: `nexora_${order._id}`,
      }));
      const attached = await Order.updateOne({ _id: order._id, ...payableFilter(), razorpayCreating: true,
        razorpayOrderId: null }, { $set: { razorpayOrderId: razorpayOrder.id, paymentMethod: "razorpay",
          reconcileAt: new Date(), razorpayCreating: false } });
      if (!attached.modifiedCount || reservation.expiresAt <= new Date()) throw new ConflictError("Checkout expired");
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

    const signature = crypto.createHmac("sha256", config.RazorPay.api_secret)
      .update(razorpay_order_id + "|" + razorpay_payment_id).digest("hex");
    if (!validSignature(signature, razorpay_signature)) throw new ValidationError("Payment signature verification failed");
    const payment = await callRazorpay(() => razorpay.payments.fetch(razorpay_payment_id));
    if (payment.id !== razorpay_payment_id) throw new ValidationError("Payment identifier mismatch");
    await PaymentService.finalizeRazorpayPayment(order, payment);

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
    const { orderId, razorpayOrderId, razorpayPaymentId } = data || {};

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

    if (razorpayOrderId && razorpayOrderId !== order.razorpayOrderId)
      throw new ValidationError("Razorpay order does not match the checkout order");
    if (order.paymentStatus === "paid") return { isPaid: true, orderId: order._id };
    if (!isPayable(order)) throw new ConflictError("Order is already finalized");
    const effectiveRazorpayOrderId = order.razorpayOrderId;
    if (!effectiveRazorpayOrderId) throw new ConflictError("No Razorpay payment was started.");
    const payments = await callRazorpay(() => razorpay.orders.fetchPayments(effectiveRazorpayOrderId));
    const captured = await PaymentService.reconcileCaptures(order, payments.items);
    if (captured) {
      logger.info(`Auto-reconciled captured payment during failure recording: ${order._id}`);
      return { isPaid: true, orderId: order._id };
    }
    if (!confirmedFailure(order, payments.items) ||
        (razorpayPaymentId && !payments.items.some(p => p.id === razorpayPaymentId))) {
      throw new ConflictError("Payment is unresolved.");
    }

    // Mark paymentStatus as failed. orderStatus stays "payment_pending" and
    // the StockReservation is kept, so the user can retry the payment
    const result = await markFailed(order);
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
    if (!isPayable(order)) {
      return {
        status: order.paymentStatus,
        isPaid: order.paymentStatus === "paid",
        orderStatus: order.orderStatus,
        reservationValid: false,
        expiresAt: null,
        cancelReason: order.cancelReason,
        order,
      };
    }

    // 2. Auto-reconcile with Razorpay (Scenario 8)
    let canSwitchPayment = false;
    let retrySafe = !order.razorpayCreating;
    if (order.razorpayOrderId) {
      try {
        const payments = await callRazorpay(() => razorpay.orders.fetchPayments(order.razorpayOrderId));
        const captured = await PaymentService.reconcileCaptures(order, payments.items);
        canSwitchPayment = confirmedFailure(order, payments.items);
        retrySafe = allFailed(order, payments.items);
        if (captured) {
          const paid = captured;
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
      const failed = await markFailed(order);
      if (failed.modifiedCount) order.paymentStatus = "failed";
      else canSwitchPayment = retrySafe = false;
    }

    // 3. Check stock reservation
    const reservation = await StockReservation.findOne({
      orderId: order._id,
      user: userId,
      status: "reserved",
    });

    const isReservationValid = validReservation(order, reservation);

    if (!isReservationValid && isPayable(order)) {
      if (reservation && reservation.expiresAt <= new Date()) {
        await require("./Orderservice").expireReservation(reservation._id);
      } else {
        await PaymentService.cancelExpiredOrder(order);
      }
      const latest = await Order.findById(order._id);
      if (latest && !isPayable(latest)) return {
        status: latest.paymentStatus, isPaid: latest.paymentStatus === "paid", orderStatus: latest.orderStatus,
        reservationValid: false, expiresAt: null, cancelReason: latest.cancelReason, order: latest,
      };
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



    if (!isPayable(order)) throw new ConflictError("Order is already finalized");
    const hold = await StockReservation.findOne({ user: userId, orderId, status: "reserved" });
    if (!validReservation(order, hold)) throw new ValidationError("Stock reservation expired. Return to checkout.");
    const guard = await alternativeFilter(order);
    const active = order.otpExpiry > new Date();
    if (active && order.otpAttempts >= config.otp.attempts) throw new ValidationError("Wait for the code to expire.");
    const otp = Mail.generateOTP("cod:" + order.id, order.otp);
    await Mail.sendCodConfirmationOtpEmail(user.email, otp, user.name, orderId);
    const saved = await Order.updateOne({
      _id: orderId, user: userId, ...payableFilter(), ...guard, razorpayCreating: { $ne: true }, otp: order.otp,
      ...(active && { otpAttempts: { $lt: config.otp.attempts } }),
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
        ...payableFilter(), ...guard,
        razorpayCreating: { $ne: true },
      }, { $set: {
        otp: null, otpExpiry: null, otpVerified: true, paymentMethod: "cod",
        paymentStatus: "cod", orderStatus: "confirmed", "trackingDates.confirmed": new Date(),
      } }, { returnDocument: "after", runValidators: true, session });
      if (!verifiedOrder) return {};
      const reservation = await consumeReservation(verifiedOrder, session);
      await PaymentService.createCouponRedemption(verifiedOrder, session);
      if (!verifiedOrder.isBuyNow) await CartService.deleteCart(userId, session);
      return { verifiedOrder, reservation };
    });

    if (verifiedOrder) {
      await removeReservationMirror(reservation);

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
          ...payableFilter(),
          ...guard,
          razorpayCreating: { $ne: true },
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

        if (existing.paymentStatus === "paid" && existing.paymentMethod === "wallet") {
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


      reservation = await consumeReservation(order, session);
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