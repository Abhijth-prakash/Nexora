const BaseController = require("../controllers/baseController");
const { aiToolArguments } = require("../utils/requestValidation");
const OrderTools = require("./orderToolExecutor");

const OrderService = require("../services/Orderservice");
const CouponService = require("../services/CouponService");
const CartService = require("../services/cartService");
const WalletService = require("../services/Walletservice");
const logger = require("../utils/logger");

const {
    ValidationError,
    AuthenticationError,
    NotFoundError,
    ConflictError
} = require("../utils/errors");

const MAX_CART_ITEMS = 20;
const MAX_ORDER_ITEMS = 10;
const MAX_TRANSACTIONS = 10;

class AccountToolExecutor {

    // Validate authenticated user
    static validateUser(context) {

        if (
            context?.isAuthenticated !== true ||
            typeof context.userId !== "string" ||
            !/^[a-f0-9]{24}$/i.test(context.userId)
        ) {
            throw new AuthenticationError(
                "Please sign in to access your account information"
            );
        }

        return context.userId;
    }


    // Validate tool arguments
    static validateArgs(args, allowedKeys = []) {

        if (
            !args ||
            typeof args !== "object" ||
            Array.isArray(args)
        ) {
            throw new ValidationError(
                "Invalid tool arguments"
            );
        }

        const invalidKeys = Object.keys(args).some(
            key => !allowedKeys.includes(key)
        );

        if (invalidKeys) {
            throw new ValidationError(
                "Unsupported tool arguments"
            );
        }
    }


    // Validate pagination
    static validatePage(page = 1) {

        if (
            !Number.isInteger(page) ||
            page < 1 ||
            page > 1000
        ) {
            throw new ValidationError(
                "Invalid page number"
            );
        }

        return page;
    }


    // Execute authenticated AI tool
    static async execute(toolName, args = {}, context = {}) {

        // User ID must come from authenticated socket context
        const userId = this.validateUser(context);

        logger.info("Executing authenticated AI tool", {
            toolName,
            userId
        });

        switch (toolName) {

            case "get_customer_orders":
            case "check_order_cancellation_eligibility":
            case "cancel_order":
                return await OrderTools.execute(toolName,
                    BaseController.validateRequest(aiToolArguments[toolName].strict(), args),
                    { ...context, userId });

            case "get_my_orders":

                this.validateArgs(args, ["page"]);

                return await this.getMyOrders(
                    userId,
                    args
                );


            case "get_my_cart":

                this.validateArgs(args);

                return await this.getMyCart(userId, context.cartCouponId);


            case "get_wallet_balance":

                this.validateArgs(args);

                return await this.getWalletBalance(userId);


            case "get_wallet_transactions":

                this.validateArgs(args, ["page", "limit"]);

                return await this.getWalletTransactions(
                    userId,
                    args
                );


            default:

                throw new ValidationError(
                    "Unknown account tool"
                );
        }
    }


    // Retrieve authenticated customer's orders
    static async getMyOrders(userId, args = {}) {

        const page = this.validatePage(args.page);

        const result = await OrderService.getOrders(
            userId,
            page,
            ""
        );

        return {

            orders: result.orders.map(order =>
                this.formatOrder(order)
            ),

            pagination: {

                currentPage: result.currentPage,

                totalPages: result.totalPages,

                totalOrders: result.totalOrders,

                hasMore:
                    result.currentPage < result.totalPages
            }
        };
    }


    // Format order information for AI
    static formatOrder(order) {

        const items = order.items || [];

        return {

            // Customer-facing short order reference
            orderReference:
                `#${String(order._id).slice(-8).toUpperCase()}`,

            orderDate: order.orderDate || order.createdAt,

            orderStatus: order.orderStatus,

            paymentStatus: order.paymentStatus,

            paymentMethod: order.paymentMethod,

            subtotal: order.subtotal,

            discountAmount: order.discountAmount,

            totalAmount: order.totalAmount,

            refundedAmount: order.refundedAmount || 0,

            totalItems: items.length,

            items: items
                .slice(0, MAX_ORDER_ITEMS)
                .map(item => ({

                    name:
                        item.product?.name ||
                        "Product information unavailable",

                    quantity: item.quantity,

                    price: item.price,

                    finalAmount: item.finalAmount,

                    status: item.status,

                    refund: {

                        amount: item.refund?.amount || 0,

                        status: item.refund?.status || "none"
                    }
                })),

            itemsTruncated:
                items.length > MAX_ORDER_ITEMS,

            tracking: {

                confirmedAt:
                    order.trackingDates?.confirmed || null,

                shippedAt:
                    order.trackingDates?.shipped || null,

                outForDeliveryAt:
                    order.trackingDates?.outForDelivery || null,

                deliveredAt:
                    order.trackingDates?.delivered || null,

                cancelledAt:
                    order.trackingDates?.cancelled || null
            }
        };
    }


    // Retrieve authenticated customer's cart
    static async getMyCart(userId, couponId) {

        const cart = await CartService.getCart(userId);

        const items = cart.items || [];

        let quote = null;
        let couponStatus = couponId ? "invalid" : "not_selected";
        if (couponId && items.some(item => item.available)) {
            try {
                quote = await CouponService.validateCoupon(userId, couponId, cart);
                couponStatus = "applied";
            } catch (error) {
                if (!(error instanceof NotFoundError || error instanceof ValidationError || error instanceof ConflictError)) {
                    throw error;
                }
            }
        }

        return {

            items: items
                .slice(0, MAX_CART_ITEMS)
                .map(item => ({

                    name:
                        item.name ||
                        "Unavailable product",

                    brand: item.brand || null,

                    variantId: item.variantId ? String(item.variantId) : null,

                    size: item.size || null,

                    color: item.color || null,

                    price: item.price ?? null,

                    quantity: item.quantity,

                    available: item.available,

                    reason: item.reason || null,

                    lineTotal: item.lineTotal ?? null
                })),

            totalItems: cart.totalItems,

            subtotal: cart.subtotal,
            coupon: quote ? { code: quote.coupon.code } : null,
            couponStatus,
            discount: quote?.discount ?? null,
            deliveryCharges: null,
            payableBeforeDelivery: quote?.finalAmount ?? null,

            totalCartEntries: items.length,

            unavailableEntries: items.filter(
                item => !item.available
            ).length,

            itemsTruncated:
                items.length > MAX_CART_ITEMS,

            note:
                "Subtotal and totalItems include only available cart items."
        };
    }


    // Retrieve wallet balance
    static async getWalletBalance(userId) {

        const wallet = await WalletService.getWallet(
            userId,
            {
                page: 1,
                limit: 1
            }
        );

        return {

            balance: wallet.balance,

            currency: "INR"
        };
    }


    // Retrieve wallet transaction history
    static async getWalletTransactions(userId, args = {}) {

        const page = this.validatePage(args.page);

        const limit = args.limit ?? MAX_TRANSACTIONS;

        if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > MAX_TRANSACTIONS
        ) {
            throw new ValidationError(
                "Invalid transaction limit"
            );
        }

        const wallet = await WalletService.getWallet(
            userId,
            {
                page,
                limit
            }
        );

        return {

            balance: wallet.balance,

            currency: "INR",

            totalRefunded: wallet.totalRefunded,

            totalOrderPayments: wallet.totalOrderPayments,

            transactions: (wallet.transactions || []).map(
                transaction => ({

                    type: transaction.type,

                    reason: transaction.reason,

                    amount: transaction.amount,

                    createdAt: transaction.createdAt
                })
            ),

            pagination: wallet.pagination
        };
    }

}

module.exports = AccountToolExecutor;
