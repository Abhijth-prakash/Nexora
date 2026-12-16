const confirmations = require("../src/redis/orderCancellationConfirmation");
const AccountToolExecutor = require("./accountToolExecutor");
const logger = require("../utils/logger");
const { ErrorUtils } = require("../utils/errors");

const inactive = "There is no active cancellation confirmation for that order in this chat. Ask to cancel the order again.";
const unavailable = "Cancellation confirmation is temporarily unavailable. Please try again or use My Orders.";
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const english = /^yes,?\s+cancel\s+(?:order\s+)?#([a-f\d]{8})[.!]?$/i;
const malayalam = /^അതെ,?\s*#([a-f\d]{8})\s*ഓർഡർ\s*റദ്ദാക്കുക[.!]?$/iu;

function parseDecision(text) {
  const match = text.match(english) ?? text.match(malayalam);
  if (match) return { confirm: true, reference: `#${match[1].toUpperCase()}` };
  if (/^(?:yes,?\s*cancel it|confirm cancellation|അതെ,?\s*റദ്ദാക്കുക)[.!]?$/iu.test(text)) return { confirm: true };
  return { reject: /^(?:no|keep (?:the |my )?order|do not cancel|don['’]t cancel|വേണ്ട|റദ്ദാക്കരുത്)[.!]?$/iu.test(text) };
}

async function handleDecision(text, context, presentedActionId) {
  const decision = parseDecision(text.trim());
  if (!context.isAuthenticated) {
    return decision.confirm ? { content: "Please sign in to manage your orders." } : null;
  }

  const pending = await confirmations.read(context);
  if (!pending) {
    if (decision.confirm) return { content: pending === undefined ? unavailable : inactive };
    return null;
  }

  const { action } = pending;
  const log = { userId: context.userId, conversationId: context.conversationId, orderId: action.orderId, actionId: action.actionId };
  const current = action.expiresAt > Date.now() && action.epoch === (context.epoch ?? null);
  const matches = presentedActionId === action.actionId &&
    (!decision.reference || decision.reference === action.reference);
  const consumed = await confirmations.consume(context, pending);
  if (!consumed) {
    logger.warn("AI cancellation confirmation was unavailable or already consumed", log);
    return decision.confirm ? { content: inactive } : null;
  }

  if (!current || !decision.confirm || !matches) {
    logger.info("AI cancellation confirmation discarded", log);
    if (decision.confirm) return { content: inactive };
    if (decision.reject) return { content: "I’ll keep your order. No cancellation was made." };
    return null;
  }

  logger.info("AI order cancellation confirmed", log);
  try {
    const result = await AccountToolExecutor.execute("cancel_order", { orderId: action.orderId }, { ...context, authorizedAction: action });
    const refund = result.refund?.status === "completed"
      ? ` ${currency.format(result.refund.amount)} was refunded to your Nexora wallet.` : "";
    return { content: `Order ${result.reference} was cancelled.${refund}`, orderCancelled: true };
  } catch (error) {
    logger.warn("AI order cancellation failed", { ...log, code: ErrorUtils.normalize(error).code });
    return { content: "I couldn’t confirm a cancellation. Check My Orders for the current status before trying again." };
  }
}

async function requestConfirmation(proposals, context) {
  if (!proposals.length) return null;
  if (proposals.length !== 1) {
    return { content: "More than one order matches. Please tell me which order reference you want to cancel." };
  }

  const proposal = proposals[0];
  const action = await confirmations.create(context, proposal);
  if (!action) return { content: unavailable };

  logger.info("AI order cancellation confirmation requested", {
    userId: context.userId, conversationId: context.conversationId, orderId: action.orderId, actionId: action.actionId,
  });
  const products = proposal.products.map(name => name.replace(/[\r\n<>]/g, " ").slice(0, 100)).join(", ");
  const refund = action.refund
    ? `If cancelled under the current terms, ${currency.format(action.refund.amount)} will be refunded to your Nexora wallet.`
    : "A wallet refund is not expected for this order.";
  return {
    actionId: action.actionId,
    content: `Order ${action.reference} contains ${products}${proposal.moreProducts ? " and more items" : ""}. Total: ${currency.format(action.amount)}. It is eligible for cancellation. ${refund}\n\nTo cancel, reply “Yes, cancel order ${action.reference}” or “അതെ, ${action.reference} ഓർഡർ റദ്ദാക്കുക” within five minutes. To keep it, reply “Keep order”.`,
  };
}

module.exports = { handleDecision, parseDecision, requestConfirmation };
