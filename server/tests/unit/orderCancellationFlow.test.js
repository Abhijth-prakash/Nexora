const confirmations = require("../../src/redis/orderCancellationConfirmation");
const executor = require("../../ai/accountToolExecutor");
const { handleDecision, requestConfirmation, parseDecision } = require("../../ai/orderCancellationFlow");

const context = { isAuthenticated: true, userId: "a".repeat(24), conversationId: "b".repeat(24), epoch: null };
const proposal = {
  orderId: "c".repeat(24), reference: "#CCCCCCCC", amount: 200, products: ["Fixture Shoe"],
  refund: { method: "wallet", amount: 200 }, reason: "Customer requested cancellation",
};
const action = { ...context, ...proposal, expiresAt: Date.now() + 300000, actionId: "fixture-action" };

test("distinguishes initial requests and vague assent from explicit English and Malayalam confirmations", () => {
  for (const input of ["Cancel order #CCCCCCCC", "Yes", "Cancel my latest order", "Yes, cancel all orders"]) {
    expect(parseDecision(input).confirm).toBeUndefined();
  }
  expect(parseDecision("Yes, cancel order #cccccccc")).toEqual({ confirm: true, reference: "#CCCCCCCC" });
  expect(parseDecision("അതെ, #CCCCCCCC ഓർഡർ റദ്ദാക്കുക")).toEqual({ confirm: true, reference: "#CCCCCCCC" });
  expect(parseDecision("Keep order")).toMatchObject({ reject: true });
});

test("renders a server-issued confirmation with exact order details and no internal identifiers", async () => {
  jest.spyOn(confirmations, "create").mockResolvedValue(action);
  const prompt = await requestConfirmation([proposal], context);
  expect(prompt.actionId).toBe(action.actionId);
  expect(prompt.content).toContain("Fixture Shoe");
  expect(prompt.content).toContain("Yes, cancel order #CCCCCCCC");
  expect(prompt.content).toContain("Nexora wallet");
  expect(prompt.content).not.toContain(action.orderId);
  expect((await requestConfirmation([proposal, proposal], context)).content).toMatch(/which order/i);
});

test.each([
  ["wrong reference", "Yes, cancel order #AAAA0000", action, "fixture-action"],
  ["expired", "Yes, cancel order #CCCCCCCC", { ...action, expiresAt: 0 }, "fixture-action"],
  ["different session epoch", "Yes, cancel order #CCCCCCCC", { ...action, epoch: "old" }, "fixture-action"],
  ["vague yes", "Yes", action, "fixture-action"],
  ["explicit confirmation from another socket", "Yes, cancel order #CCCCCCCC", action, "other"],
  ["generic confirmation from another socket", "Yes, cancel it", action, "other"],
  ["rejection", "Keep order", action, "fixture-action"],
])("does not execute after %s", async (_name, message, stored, presented) => {
  jest.spyOn(confirmations, "read").mockResolvedValue({ action: stored, raw: "fixture" });
  const consume = jest.spyOn(confirmations, "consume").mockResolvedValue(true);
  const tool = jest.spyOn(executor, "execute").mockResolvedValue({});
  expect((await handleDecision(message, context, presented))?.orderCancelled).toBeUndefined();
  expect(consume).toHaveBeenCalledTimes(1);
  expect(tool).not.toHaveBeenCalled();
});

test("requires atomic consumption and accurately handles a service failure", async () => {
  jest.spyOn(confirmations, "read").mockResolvedValue({ action, raw: "fixture" });
  jest.spyOn(confirmations, "consume").mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const tool = jest.spyOn(executor, "execute").mockRejectedValue(new Error("internal provider details"));
  expect((await handleDecision("Yes, cancel order #CCCCCCCC", context, action.actionId)).orderCancelled).toBeUndefined();
  const failure = await handleDecision("Yes, cancel order #CCCCCCCC", context, action.actionId);
  expect(tool).toHaveBeenCalledTimes(1);
  expect(failure.content).toMatch(/couldn’t confirm/i);
  expect(failure.content).not.toContain("internal provider details");
});

test("fails closed if Redis is unavailable or the action belongs to a different conversation", async () => {
  jest.spyOn(confirmations, "read").mockResolvedValueOnce(undefined).mockResolvedValueOnce(null);
  const tool = jest.spyOn(executor, "execute");
  expect((await handleDecision("Yes, cancel order #CCCCCCCC", context)).content).toMatch(/temporarily unavailable/i);
  expect((await handleDecision("Yes, cancel order #CCCCCCCC", { ...context, conversationId: "d".repeat(24) })).content).toMatch(/no active/i);
  expect(tool).not.toHaveBeenCalled();
});
