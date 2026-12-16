const orderId = { type: "string", pattern: "^[a-fA-F0-9]{24}$" };
const eligibility = {
  orderId,
  requestConfirmation: { type: "boolean", description: "Set true only when the customer explicitly wants to cancel this exact order." },
  reason: { type: "string", maxLength: 500 },
};

const makeTool = (name, description, properties, required = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});

module.exports = [
  makeTool("get_customer_orders", "Find the signed-in customer's orders. Use page 1 for latest orders. Ask which order when matches are ambiguous.", {
    page: { type: "integer", minimum: 1, maximum: 100 },
    reference: { type: "string", pattern: "^#?(?:[a-fA-F0-9]{8}|[a-fA-F0-9]{24})$" },
    productName: { type: "string", maxLength: 100 },
    status: { type: "string", enum: ["confirmed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned", "return_requested"] },
    from: { type: "string", description: "ISO date-time for the inclusive start of the range" },
    to: { type: "string", description: "ISO date-time for the inclusive end of the range" },
  }),
  makeTool("check_order_cancellation_eligibility", "Check cancellation and expected refund for an exact order ID returned by get_customer_orders. Request confirmation only for an unambiguous cancellation request.", eligibility, ["orderId"]),
  makeTool("cancel_order", "Execute a cancellation authorized by the trusted server confirmation flow.", { orderId }, ["orderId"]),
];
