const request = require("supertest");
const express = require("express");
const cookieParser = require("cookie-parser");

const Order = require("../../models/Order");
const Review = require("../../models/Review");
const router = require("../../routes/user/ProductRoutes");
const { errorHandler } = require("../../middilewares/errorHandler");
const { generateUserToken } = require("../../utils/jwt");

const buyer = "000000000000000000000001";
const otherBuyer = "000000000000000000000002";
const product = "000000000000000000000003";
const otherProduct = "000000000000000000000004";
const variant = "000000000000000000000005";
const otherVariant = "000000000000000000000006";

const item = { product, variantId: variant, status: "active" };
const paid = {
  user: buyer,
  items: [item],
  paymentStatus: "paid",
  orderStatus: "delivered",
};

function matches(document, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some((option) => matches(document, option));
    if (value && "$elemMatch" in Object(value)) {
      return document[key].some((entry) => matches(entry, value.$elemMatch));
    }
    if (value && "$in" in Object(value)) return value.$in.includes(document[key]);
    return String(document[key]) === String(value);
  });
}

describe("Review eligibility and submission agree on delivered purchases", () => {
  const root = "/api/users/products";
  const app = express();
  app.use(express.json(), cookieParser());
  app.use("/api/users", router);
  app.use(errorHandler);
  const token = generateUserToken({ id: buyer });

  const cases = [
    { name: "requires sign-in", orders: [paid], status: 401, guest: true },
    { name: "rejects no purchase", orders: [], status: 403 },
    { name: "rejects another customer's order", orders: [{ ...paid, user: otherBuyer }], status: 403 },
    { name: "rejects another product", orders: [{ ...paid, items: [{ ...item, product: otherProduct }] }], status: 403 },
    { name: "rejects an unpurchased variant", orders: [paid], variantId: otherVariant, status: 403 },
    { name: "rejects a cancelled item alongside an active line", orders: [
      { ...paid, items: [{ ...item, status: "cancelled" }, { ...item, product: otherProduct }] },
    ], status: 403 },
    { name: "rejects a pending payment", orders: [{ ...paid, paymentStatus: "pending" }], status: 403 },
    { name: "rejects a confirmed prepaid order", orders: [{ ...paid, orderStatus: "confirmed" }], status: 403 },
    { name: "rejects a shipped prepaid order", orders: [{ ...paid, orderStatus: "shipped" }], status: 403 },
    { name: "rejects an order out for delivery", orders: [{ ...paid, orderStatus: "out_for_delivery" }], status: 403 },
    { name: "rejects a fully refunded purchase", orders: [{ ...paid, paymentStatus: "refunded" }], status: 403 },
    { name: "rejects a failed payment", orders: [{ ...paid, paymentStatus: "failed" }], status: 403 },
    { name: "rejects a cancelled order", orders: [{ ...paid, orderStatus: "cancelled" }], status: 403 },
    { name: "rejects a returned order", orders: [{ ...paid, orderStatus: "returned" }], status: 403 },
    { name: "rejects COD before delivery", orders: [{ ...paid, paymentStatus: "cod", orderStatus: "confirmed" }], status: 403 },
    { name: "allows delivered COD", orders: [{ ...paid, paymentStatus: "cod", orderStatus: "delivered" }], status: 201 },
    { name: "allows a paid product-level review", orders: [paid], status: 201 },
    { name: "allows the exact purchased variant", orders: [paid], variantId: variant, status: 201 },
    { name: "allows active items in partially refunded orders", orders: [{ ...paid, paymentStatus: "partially_refunded" }], status: 201 },
    { name: "blocks a duplicate whole-product review", orders: [paid], existingVariant: null, status: 409 },
    { name: "blocks a duplicate review for the same variant", orders: [paid], variantId: variant, existingVariant: variant, status: 409 },
    { name: "allows reviews for two separately purchased variants", orders: [paid], variantId: variant, existingVariant: otherVariant, status: 201 },
    { name: "keeps a whole-product review separate from a variant review", orders: [paid], variantId: variant, existingVariant: null, status: 201 },
    { name: "rejects an invalid product ID", orders: [paid], productId: "invalid", status: 400 },
    { name: "rejects an invalid variant ID", orders: [paid], variantId: "invalid", status: 400 },
  ];

  test.each(cases)("$name", async entry => {
    const lookup = jest.spyOn(Order.collection, "findOne").mockImplementation(async (filter) =>
      entry.orders.find((order) => matches(order, filter)) ?? null);
    const existing = { _id: "existing", user: buyer, product, variant: entry.existingVariant };
    const checkReview = jest.spyOn(Review.collection, "findOne").mockImplementation(async (filter) =>
      "existingVariant" in entry && matches(existing, filter) ? existing : null);
    const create = jest.spyOn(Review, "create").mockImplementation(async (data) => ({ _id: "new", ...data }));

    const headers = { "content-type": "application/json" };
    if (!entry.guest) headers.cookie = `userToken=${token}`;
    const productId = entry.productId ?? product;
    const query = entry.variantId ? `?variantId=${entry.variantId}` : "";
    const eligibility = await request(app).get(`${root}/reviews/eligibility/${productId}${query}`).set(headers);
    const eligibilityBody = eligibility.body;
    const valid = !entry.guest && entry.status !== 400;
    expect(eligibility.status).toBe(valid ? 200 : entry.status);
    if (valid) {
      expect(eligibilityBody.data).toEqual({
        hasPurchased: [201, 409].includes(entry.status),
        hasReviewed: entry.status === 409,
        canReview: entry.status === 201,
      });
    }

    const response = await request(app).post(`${root}/review`).set(headers)
      .send({ productId, variantId: entry.variantId, rating: 5 });
    const body = response.body;
    expect(response.status).toBe(entry.status);
    expect(lookup).toHaveBeenCalledTimes(valid ? 2 : 0);
    expect(checkReview).toHaveBeenCalledTimes(valid ? (entry.status === 403 ? 1 : 2) : 0);
    expect(create).toHaveBeenCalledTimes(entry.status === 201 ? 1 : 0);
    if (entry.status === 403) {
      expect(body.error.code).toBe("AUTHORIZATION_ERROR");
      expect(body.error.message).toMatch(/only review/);
    }
  });
});

require("../setup/mongo").mongoFixture();
beforeAll(() => Promise.all([buyer].map(require("../setup/customer"))));
