const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
        size: { type: String, default: null },
        name: String,
        color: String,
        image: String,
        quantity: { type: Number, required: true, min: 1 },
        price: { type: Number, required: true, min: 0 },

        discountShare: { type: Number, default: 0, min: 0 },
        finalAmount: { type: Number, required: true, min: 0 },

        status: {
          type: String,
          enum: ["active", "cancelled", "return_requested", "returned"],
          default: "active",
        },
        cancelReason: {
          type: String,
          trim: true,
          maxlength: 500,
          default: null,
        },
        cancelledBy: {
          type: String,
          enum: ["user", "admin", "system", null],
          default: null,
        },
        cancelledAt: { type: Date, default: null },
        refund: {
          amount: { type: Number, default: 0, min: 0 },
          status: {
            type: String,
            enum: ["none", "pending", "completed", "failed"],
            default: "none",
          },
          refundedAt: { type: Date, default: null },
        },
      },
    ],

    address: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Address",
      required: true,
    },

    deliveryAddress: {
      type: new mongoose.Schema({
        fullName: String, phone: String, address: String, city: String,
        state: String, zipCode: String, country: String,
      }, { _id: false }),
    },

    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },

    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      default: null,
    },

    isBuyNow: {
      type: Boolean,
      default: false,
    },

    paymentStatus: {
      type: String,
      enum: [
        "pending",
        "paid",
        "failed",
        "partially_refunded",
        "refunded",
        "cod",
      ],
      default: "pending",
    },

    refundedAmount: { type: Number, default: 0, min: 0 },

    paymentMethod: {
      type: String,
      enum: ["razorpay", "cod", "wallet"],
    },

    codCollectionConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", select: false },
    codCollectionConfirmedAt: { type: Date, select: false },

    reconcileAt: { type: Date, select: false },
    razorpayFailureCount: { type: Number, default: 0 },
    razorpayCreating: { type: Boolean, default: false, select: false },
    razorpayOrderId: {
      type: String,
      default: null,
    },

    razorpay_payment_id: {
      type: String,
      default: null,
    },

    orderDate: {
      type: Date,
      default: Date.now,
    },

    otp: {
      select: false,
      type: String,
      default: null,
    },

    otpExpiry: {
      select: false,
      type: Date,
      default: null,
    },

    otpAttempts: {
      select: false,
      type: Number,
      default: 0,
    },

    otpVerified: {
      select: false,
      type: Boolean,
      default: false,
    },

    orderStatus: {
      type: String,
      enum: [
        "payment_pending",
        "confirmed",
        "shipped",
        "out_for_delivery",
        "delivered",
        "cancelled",
        "return_requested",
        "returned",
      ],
      default: "payment_pending",
    },

    cancelReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    cancelledBy: {
      type: String,
      enum: ["user", "admin", "system", null],
      default: null,
    },

    return: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Return",
      default: null,
    },

    trackingDates: {
      confirmed: { type: Date, default: null },
      shipped: { type: Date, default: null },
      outForDelivery: { type: Date, default: null },
      delivered: { type: Date, default: null },
      cancelled: { type: Date, default: null },
      returnRequested: { type: Date, default: null },
      returned: { type: Date, default: null },
    },
    cancelRefund: {
      amount: { type: Number, default: 0, min: 0 },
      status: {
        type: String,
        enum: ["pending", "completed", "failed"],
        default: "pending",
      },
      method: { type: String, enum: ["wallet"], default: "wallet" },
      refundedAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, data) {
        delete data.otp;
        delete data.otpExpiry;
        delete data.otpAttempts;
        delete data.otpVerified;
        return data;
      },
    },
  },
);

// Indexes
for (const field of ["razorpayOrderId", "razorpay_payment_id"]) {
  orderSchema.index({ [field]: 1 }, { unique: true, partialFilterExpression: { [field]: { $type: "string" } } });
}
orderSchema.index({ reconcileAt: 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ orderDate: -1 });

orderSchema.statics.placedFilter = () => ({
  orderStatus: { $ne: "payment_pending" },
  paymentStatus: { $nin: ["pending", "failed"] },
});

// Get populated order
orderSchema.statics.getCart = function (filter = {}) {
  return this.find(filter)
    .populate("user", "name email")
    .populate("items.product")
    .populate("address")
    .populate("coupon")
    .populate("return");
};

const Order = mongoose.model("Order", orderSchema);

module.exports = Order;
