const OrderService = require("../services/Orderservice");
const User = require("../models/User");
const logger = require("../utils/logger");
const { AuthenticationError, ConflictError, NotFoundError, ValidationError } = require("../utils/errors");

const orderReference = id => `#${String(id).slice(-8).toUpperCase()}`;

function summary(order) {
  return {
    orderId: String(order._id),
    reference: orderReference(order._id),
    products: order.items.slice(0, 10).map(item => item.product?.name || "Unavailable product"),
    moreProducts: order.items.length > 10,
    amount: order.totalAmount,
    status: order.orderStatus,
    paymentStatus: order.paymentStatus,
    date: order.createdAt,
    ...OrderService.cancellationEligibility(order),
  };
}

async function requireCurrentSession(context) {
  if (!context.userTokenExpiresAt || context.userTokenExpiresAt <= Date.now() ||
      !await User.exists({ _id: context.userId, banned: { $ne: true }, nexusCancellationEpoch: context.epoch ?? null })) {
    throw new AuthenticationError("Please sign in again to manage your orders");
  }
}

async function ownedOrder(context, id) {
  try {
    return await OrderService.cancellationOrder(context.userId, id);
  } catch (error) {
    if (error instanceof NotFoundError) logger.warn("AI order unavailable to customer", { userId: context.userId, orderId: id });
    throw error;
  }
}

async function execute(toolName, args, context) {
  await requireCurrentSession(context);
  const { userId, conversationId } = context;
  if (toolName === "get_customer_orders") {
    if (args.from && args.to && new Date(args.from) > new Date(args.to)) throw new ValidationError("Invalid order date range");
    logger.info("AI order retrieval requested", { userId, conversationId });
    const result = await OrderService.getOrders(userId, args.page, args.reference ?? "", args);
    const orders = result.orders.map(summary);
    context.recordOrderLookup?.(orders, result.totalOrders, args.page ?? 1);
    return { orders, currentPage: result.currentPage, totalPages: result.totalPages, totalOrders: result.totalOrders };
  }

  if (toolName === "cancel_order") {
    const action = context.authorizedAction;
    if (!action || action.userId !== userId || action.conversationId !== conversationId ||
        action.orderId !== args.orderId || action.epoch !== (context.epoch ?? null) || action.expiresAt <= Date.now()) {
      throw new ConflictError("A current cancellation confirmation is required");
    }
    const current = summary(await ownedOrder(context, args.orderId));
    if (!current.eligible) throw new ConflictError(current.reason);
    if (current.amount !== action.amount || current.refund?.amount !== action.refund?.amount) {
      throw new ConflictError("The order terms changed. Request a new cancellation confirmation.");
    }
    const cancelled = await OrderService.cancelOrder(userId, {
      orderId: args.orderId, cancelReason: action.reason,
    }, { source: "nexus_ai", expected: { amount: action.amount, refund: action.refund } });
    return { reference: current.reference, refund: cancelled.cancelRefund };
  }

  const order = summary(await ownedOrder(context, args.orderId));
  logger.info("AI order cancellation eligibility checked", { userId, conversationId, orderId: args.orderId, eligible: order.eligible });
  if (order.eligible && args.requestConfirmation && conversationId && context.proposeCancellation) {
    context.proposeCancellation({ ...order, reason: args.reason ?? "Customer requested cancellation via Nexus AI" });
  }
  return order;
}

module.exports = { execute };
