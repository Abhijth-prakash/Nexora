const mockCompletion = jest.fn();
jest.mock("groq-sdk", () => class Groq {
  chat = { completions: { create: mockCompletion } };
});

const { generateResponse } = require("../../services/aiService");
const executor = require("../../ai/accountToolExecutor");

const context = {
  isAuthenticated: true, userId: "a".repeat(24), conversationId: "b".repeat(24),
  userTokenExpiresAt: Date.now() + 600000,
};
const call = (name, args) => ({ id: "tool-1", type: "function", function: { name, arguments: JSON.stringify(args) } });
const reply = message => ({ choices: [{ message }] });

test("the model cannot invoke the cancellation mutation or inject an authorization argument", async () => {
  mockCompletion
    .mockResolvedValueOnce(reply({ tool_calls: [call("cancel_order", { orderId: "c".repeat(24) })] }))
    .mockResolvedValueOnce(reply({ tool_calls: [call("check_order_cancellation_eligibility", {
      orderId: "c".repeat(24), authorizedAction: { confirmed: true },
    })] }))
    .mockResolvedValueOnce(reply({ content: "Please confirm your order details." }));

  const execute = jest.spyOn(executor, "execute");
  await generateResponse("Cancel an order", "Customer", [], context);
  expect(mockCompletion.mock.calls[0][0].tools.map(tool => tool.function.name)).not.toContain("cancel_order");
  expect(execute).not.toHaveBeenCalled();
  for (const [request] of mockCompletion.mock.calls.slice(1)) {
    expect(request.messages.some(message => message.role === "tool" && JSON.parse(message.content).success === false)).toBe(true);
  }
});

test("gives the model a private lookup result while replacing known internal order IDs in its answer", async () => {
  const orderId = "c".repeat(24);
  mockCompletion
    .mockResolvedValueOnce(reply({ tool_calls: [call("get_customer_orders", { productName: "Trainer" })] }))
    .mockResolvedValueOnce(reply({ content: `Your latest order is ${orderId}.` }));
  const execute = jest.spyOn(executor, "execute").mockResolvedValue({ orders: [{ orderId, reference: "#CCCCCCCC" }] });
  const result = await generateResponse("Show my trainer orders", "Customer", [], context);
  expect(execute).toHaveBeenCalledWith("get_customer_orders", { productName: "Trainer" }, expect.objectContaining({ userId: context.userId }));
  expect(result.content).toBe("Your latest order is #CCCCCCCC.");
});

test("withholds private order tools from guest sessions", async () => {
  mockCompletion.mockResolvedValueOnce(reply({ content: "Please sign in." }));
  expect((await generateResponse("Show my orders", null)).content).toBe("Please sign in.");
  expect(mockCompletion.mock.calls[0][0].tools.map(tool => tool.function.name)).not.toContain("get_customer_orders");
});
