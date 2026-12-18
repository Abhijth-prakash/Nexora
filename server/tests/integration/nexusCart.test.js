const mockCompletion = jest.fn();
jest.mock("groq-sdk", () => class Groq {
  chat = { completions: { create: mockCompletion } };
});

const { Types } = require("mongoose");
const { Coupon, CouponRedemption } = require("../../models/Coupon");
const Cart = require("../../models/Cart");
const Product = require("../../models/Product");
const Message = require("../../models/Message");
const Conversation = require("../../models/Conversation");
const AccountToolExecutor = require("../../ai/accountToolExecutor");
const { generateResponse } = require("../../services/aiService");
const chatSocket = require("../../sockets/chatSocket");
const socketAuth = require("../../middilewares/socketAuth");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();
const id = () => new Types.ObjectId();
let customer, context, coupon, expired;

beforeAll(async () => {
  customer = id();
  context = { isAuthenticated: true, userId: String(customer) };
  const product = await Product.create({
    name: "Test shoes", brand: "Fixture", description: "Fixture",
    price: 400, stock: 3, category: id(), subCategory: id(),
    variants: [{ color: "blue", price: 366, stock: 4 }],
  });
  await Cart.create({ user: customer, items: [{ product: product._id, variantId: product.variants[0]._id, size: "M", quantity: 2 }] });
  const offer = { discountType: "fixed", discountValue: 183, startDate: new Date(Date.now() - 20000) };
  coupon = await Coupon.create({ ...offer, code: "SAVE183", expiryDate: new Date(Date.now() + 100000) });
  expired = await Coupon.create({ ...offer, code: "EXPIRED", expiryDate: new Date(Date.now() - 5000) });
});

test("the tool uses the authenticated cart snapshot and only quotes a validated discount", async () => {
  const plain = await AccountToolExecutor.execute("get_my_cart", {}, context);
  expect(plain).toMatchObject({ subtotal: 732, couponStatus: "not_selected", payableBeforeDelivery: null, deliveryCharges: null });
  const quote = await AccountToolExecutor.execute("get_my_cart", {}, { ...context, cartCouponId: coupon.id });
  expect(quote).toMatchObject({
    subtotal: 732, discount: 183, payableBeforeDelivery: 549, deliveryCharges: null,
    couponStatus: "applied", coupon: { code: "SAVE183" },
    items: [{ name: "Test shoes", color: "blue", size: "M", quantity: 2, price: 366 }],
  });
});

test("expired, unknown and account-exhausted coupons never create a payable quote", async () => {
  const limited = await Coupon.create({
    code: "USEDONCE", discountType: "fixed", discountValue: 100,
    startDate: new Date(Date.now() - 10000), expiryDate: new Date(Date.now() + 10000), perUserLimit: 1,
  });
  await CouponRedemption.create({ coupon: limited._id, user: customer, order: id(), discountAmount: 100 });
  for (const cartCouponId of [expired.id, String(id()), limited.id]) {
    const result = await AccountToolExecutor.execute("get_my_cart", {}, { ...context, cartCouponId });
    expect(result).toMatchObject({ subtotal: 732, couponStatus: "invalid", coupon: null, payableBeforeDelivery: null });
  }
});

test("a second account cannot inject the first account's ID or totals", async () => {
  const second = { isAuthenticated: true, userId: String(id()), cartCouponId: coupon.id };
  await expect(AccountToolExecutor.execute("get_my_cart", {}, second)).resolves.toMatchObject({ items: [], subtotal: 0 });
  await expect(AccountToolExecutor.execute("get_my_cart", { userId: String(customer) }, second)).rejects.toThrow();
  await expect(AccountToolExecutor.execute("get_my_cart", {}, { userId: String(customer) })).rejects.toThrow("Please sign in");
});

test("a natural-language cart tool call renders the output without letting Groq rewrite amounts", async () => {
  mockCompletion.mockResolvedValueOnce({ choices: [{ message: {
    content: "Invented total ₹999",
    tool_calls: [{ id: "cart", function: { name: "get_my_cart", arguments: "{}" } }],
  } }] });
  const reply = await generateResponse("How much do my items cost?", undefined, [], { ...context, cartCouponId: coupon.id });
  expect(reply.content).toContain("Payable before delivery: ₹549");
  expect(reply.content).not.toContain("₹999");
  expect(mockCompletion).toHaveBeenCalledTimes(1);
});

function fakeSocket(fields = {}) {
  const handlers = new Map();
  const socket = {
    id: "fixture", handshake: { address: "127.0.0.4" },
    on: (event, cb) => handlers.set(event, cb), emit: jest.fn(), ...fields,
  };
  chatSocket(socket);
  return { socket, send: handlers.get("send-message") };
}

test("an authenticated suggestion persists both messages and rejects concurrent submission", async () => {
  const { socket, send } = fakeSocket(context);
  const task = send({ message: "What is in my cart?", cartCouponId: coupon.id });
  await send({ message: "Duplicate" });
  await task;
  const [, reply] = socket.emit.mock.calls.find(([event]) => event === "receive-message");
  expect(reply.content).toContain("₹549");
  expect(socket.emit).toHaveBeenCalledWith("chat-error", "Please wait for my previous response.");
  expect(socket.emit).toHaveBeenCalledWith("ai-typing", true);
  expect(socket.emit).toHaveBeenLastCalledWith("ai-typing", false);
  const messages = await Message.find({ conversationId: reply.conversationId }).sort({ createdAt: 1 });
  expect(messages.map(message => message.role)).toEqual(["user", "assistant"]);
  expect(await Conversation.exists({ _id: reply.conversationId, userId: customer })).toBeTruthy();
});

test("explicit guest mode ignores stale cookies and chat remains transient", async () => {
  const guest = { handshake: { auth: { guest: true }, headers: { cookie: "userToken=expired.fixture.token" } } };
  const next = jest.fn();
  await socketAuth(guest, next);
  expect(next).toHaveBeenCalledWith();
  expect(guest).toMatchObject({ isAuthenticated: false, userId: null });
  const { socket, send } = fakeSocket();
  await send({ message: "What is in my cart?", cartCouponId: coupon.id });
  expect(socket.emit).toHaveBeenCalledWith("receive-message", expect.objectContaining({
    conversationId: null, content: "Sign in to see your cart information.",
  }));
});

test("guest suggestion handling still enforces the socket rate limit", async () => {
  const { socket, send } = fakeSocket({ handshake: { address: "127.0.0.5" } });
  for (let index = 0; index < 6; index += 1) await send({ message: "What is in my cart?" });
  expect(socket.emit.mock.calls.filter(([event]) => event === "receive-message")).toHaveLength(5);
  expect(socket.emit).toHaveBeenCalledWith("chat-error", "Too many messages. Please try again shortly.");
});
