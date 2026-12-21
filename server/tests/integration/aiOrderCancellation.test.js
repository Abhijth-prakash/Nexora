if (process.env.NEXORA_TEST_REDIS_PORT) jest.dontMock("redis");

const mockCompletion = jest.fn();
jest.mock("groq-sdk", () => class Groq {
  chat = { completions: { create: mockCompletion } };
});

const mongoose = require("mongoose");
const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const AuthController = require("../../controllers/users/authController");
const { generateUserToken } = require("../../utils/jwt");
require("../../models/Return");
const User = require("../../models/User");
const Product = require("../../models/Product");
const Order = require("../../models/Order");
const StockReservation = require("../../models/StockReservation");
const Wallet = require("../../models/Wallet");
const chatSocket = require("../../sockets/chatSocket");
const ConversationService = require("../../services/conversationService");
const OrderService = require("../../services/Orderservice");
const Tool = require("../../ai/accountToolExecutor");
const confirmations = require("../../src/redis/orderCancellationConfirmation");
const { handleDecision, requestConfirmation } = require("../../ai/orderCancellationFlow");
const { startRedis, stopRedis, run } = require("../../src/redis/client");
const { mongoFixture } = require("../setup/mongo");

const redisPort = process.env.NEXORA_TEST_REDIS_PORT;
(redisPort ? describe : describe.skip)("Nexus AI order cancellation with isolated Redis and MongoDB", () => {
  mongoFixture({ replicaSet: true });
  let user;
  let context;
  let order;
  let product;
  let proposals;

  beforeAll(async () => {
    startRedis({
      url: `redis://127.0.0.1:${redisPort}/13`, onReady() {}, onExpiry() {},
    });
    for (let i = 0; i < 80 && await run("fixture ping", client => client.ping()) !== "PONG"; i++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    expect(await run("fixture ping", client => client.ping())).toBe("PONG");
    user = await User.create({ verified: true, name: "Test Shopper", email: "shopper@example.com" });
  });

  beforeEach(async () => {
    await User.updateOne({ _id: user.id }, { $unset: { nexusCancellationEpoch: "" } });
    await Promise.all([Order.deleteMany(), StockReservation.deleteMany(), Wallet.deleteMany()]);
    proposals = [];
    context = {
      isAuthenticated: true, userId: user.id, conversationId: String(new mongoose.Types.ObjectId()),
      userTokenExpiresAt: Date.now() + 600000, epoch: null, proposeCancellation: proposal => proposals.push(proposal),
    };
    product = await Product.create({
      name: "Fixture Trainer", description: "Fixture only", brand: "Test", price: 120, stock: 0,
      category: new mongoose.Types.ObjectId(), subCategory: new mongoose.Types.ObjectId(),
    });
    order = await Order.create({
      user: user.id, address: new mongoose.Types.ObjectId(), items: [{ product: product.id, quantity: 1, price: 120, finalAmount: 120 }],
      orderStatus: "confirmed", paymentStatus: "paid", paymentMethod: "razorpay", subtotal: 120, totalAmount: 120,
    });
    await StockReservation.create({
      user: user.id, orderId: order.id, items: [{ product: product.id, quantity: 1 }],
      status: "confirmed", totalAmount: 120, expiresAt: new Date(Date.now() + 600000),
    });
  });

  afterAll(() => stopRedis());

  async function stage() {
    await Tool.execute("check_order_cancellation_eligibility", { orderId: order.id, requestConfirmation: true }, context);
    return requestConfirmation(proposals, context);
  }

  test("filters owned orders, blocks spoofed arguments and guest access, and rejects another customer's order", async () => {
    const other = await Order.create({
      ...order.toObject(), _id: new mongoose.Types.ObjectId(), user: new mongoose.Types.ObjectId(),
    });
    const found = await Tool.execute("get_customer_orders", { productName: "Trainer", status: "confirmed" }, context);
    expect(found.orders.map(entry => entry.orderId)).toEqual([order.id]);
    expect(found.orders[0]).not.toHaveProperty("address");
    await expect(Tool.execute("get_customer_orders", { userId: other.user.toString() }, context)).rejects.toMatchObject({ statusCode: 400 });
    await expect(Tool.execute("get_customer_orders", {}, {})).rejects.toMatchObject({ statusCode: 401 });
    await expect(Tool.execute("check_order_cancellation_eligibility", { orderId: other.id }, context)).rejects.toMatchObject({ statusCode: 404 });
    await expect(Tool.execute("cancel_order", { orderId: order.id }, context)).rejects.toMatchObject({ statusCode: 409 });
  });

  test("binds the action to one conversation and restores stock and wallet at most once with concurrent confirmations and manual cancellation", async () => {
    const prompt = await stage();
    expect(prompt.content).toContain("Fixture Trainer");
    const text = `Yes, cancel order #${order.id.slice(-8)}`;
    const differentChat = await handleDecision(text, { ...context, conversationId: String(new mongoose.Types.ObjectId()) });
    expect(differentChat.orderCancelled).toBeUndefined();
    const results = await Promise.allSettled([
      handleDecision(text, context, prompt.actionId), handleDecision(text, context, prompt.actionId),
      OrderService.cancelOrder(user.id, { orderId: order.id, cancelReason: "Manual request" }),
    ]);
    expect(results.filter(result => result.status === "fulfilled" && result.value.orderCancelled === true).length).toBeLessThanOrEqual(1);
    const saved = await Order.findById(order.id).lean();
    expect(saved).toMatchObject({ orderStatus: "cancelled", paymentStatus: "refunded", cancelRefund: { amount: 120, status: "completed", method: "wallet" } });
    expect((await Product.findById(product.id)).stock).toBe(1);
    expect((await Wallet.findOne({ user: user.id })).balance).toBe(120);
    expect((await handleDecision(text, context)).orderCancelled).toBeUndefined();
  });

  test("confirms through AI after a rejected action and preserves the existing wallet refund workflow", async () => {
    await stage();
    expect((await handleDecision("Keep order", context)).content).toMatch(/keep your order/i);
    expect((await Order.findById(order.id)).orderStatus).toBe("confirmed");
    proposals = [];
    const prompt = await stage();
    const confirmed = await handleDecision("Yes, cancel it", context, prompt.actionId);
    expect(confirmed).toMatchObject({ orderCancelled: true, content: expect.stringContaining("refunded to your Nexora wallet") });
    expect((await Product.findById(product.id)).stock).toBe(1);
    expect((await Wallet.findOne({ user: user.id })).balance).toBe(120);
  });

  test("runs the socket conversation from lookup and rejection to confirmation, persistence, and the admin view", async () => {
    const events = [];
    const handlers = new Map();
    chatSocket({
      id: "test-socket", isAuthenticated: true, userId: user.id, userName: user.name,
      userTokenExpiresAt: Date.now() + 600000, nexusCancellationEpoch: null,
      on: (event, handler) => handlers.set(event, handler),
      emit: (event, payload) => events.push({ event, payload }),
    });
    const model = message => ({ choices: [{ message }] });
    const tool = (name, args) => model({ tool_calls: [{ id: name, type: "function",
      function: { name, arguments: JSON.stringify(args) },
    }] });
    const lookup = tool("get_customer_orders", {});
    const check = tool("check_order_cancellation_eligibility", { orderId: order.id, requestConfirmation: true });
    const answer = model({ content: "Here are your order details." });
    const latest = () => events.filter(entry => entry.event === "receive-message").at(-1)?.payload;
    const send = async message => {
      await handlers.get("send-message")({ message, conversationId: latest()?.conversationId ?? null });
      return latest();
    };

    mockCompletion.mockResolvedValueOnce(lookup).mockResolvedValueOnce(answer);
    const recent = await send("Show my recent orders");
    expect(recent.content).toBe("Here are your order details.");
    expect(mockCompletion.mock.calls[1][0].messages.find(message => message.role === "tool").content).toContain("Fixture Trainer");

    mockCompletion.mockResolvedValueOnce(lookup).mockResolvedValueOnce(check).mockResolvedValueOnce(answer);
    const firstPrompt = await send("Cancel my latest order");
    expect(firstPrompt.content).toContain("Fixture Trainer");
    expect(firstPrompt.content).not.toContain(order.id);
    expect(await send("Keep order")).toMatchObject({ content: expect.stringContaining("No cancellation") });
    expect((await Order.findById(order.id)).orderStatus).toBe("confirmed");

    mockCompletion.mockResolvedValueOnce(lookup).mockResolvedValueOnce(check).mockResolvedValueOnce(answer);
    expect((await send("Cancel my latest order")).content).toContain("Nexora wallet");
    expect(await send("Yes, cancel it")).toMatchObject({ orderCancelled: true, content: expect.stringContaining("was cancelled") });
    expect((await send("Yes, cancel it")).content).toMatch(/no active/i);
    expect(events.filter(entry => entry.event === "ai-typing").map(entry => entry.payload)).toEqual(
      Array.from({ length: 6 }, () => [true, false]).flat()
    );

    const history = await ConversationService.getRecentHistory(recent.conversationId, user.id);
    expect(history.some(message => message.role === "assistant" && message.content.includes("was cancelled"))).toBe(true);
    const customer = await OrderService.getOrders(user.id, 1, "");
    expect(customer.orders.find(item => item.id === order.id).orderStatus).toBe("cancelled");
    const admin = await OrderService.getOrdersAdmin({ page: 1, limit: 5, status: "cancelled" });
    expect(admin.orders.map(item => String(item._id))).toContain(order.id);
    const wallet = await Wallet.findOne({ user: user.id }).lean();
    expect(wallet.transactions).toHaveLength(1);
  });

  test("rechecks state changes, expiry, and logout before executing", async () => {
    const text = `Yes, cancel order #${order.id.slice(-8)}`;
    const initial = await stage();
    const old = await confirmations.read(context);
    expect(old.action.expiresAt - old.action.createdAt).toBe(300000);
    await Order.updateOne({ _id: order.id }, { $set: { orderStatus: "shipped" } });
    expect((await handleDecision(text, context, initial.actionId)).orderCancelled).toBeUndefined();
    expect((await Order.findById(order.id)).orderStatus).toBe("shipped");

    await Order.updateOne({ _id: order.id }, { $set: { orderStatus: "confirmed" } });
    proposals = [];
    const expiring = await stage();
    const now = Date.now;
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now() + 301000);
    expect((await handleDecision(text, context, expiring.actionId)).orderCancelled).toBeUndefined();
    clock.mockRestore();

    proposals = [];
    const revoked = await stage();
    const app = express();
    app.use(cookieParser());
    app.get("/logout", AuthController.logout);
    await request(app).get("/logout")
      .set("Cookie", `userToken=${generateUserToken({ id: user.id })}`).expect(200);
    expect((await handleDecision(text, context, revoked.actionId)).orderCancelled).toBeUndefined();
    expect((await Order.findById(order.id)).orderStatus).toBe("confirmed");
  });
});
