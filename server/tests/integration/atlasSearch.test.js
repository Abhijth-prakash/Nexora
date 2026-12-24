// Exercise the real HTTP contract, MongoDB hydration and fallback without mongot.
const express = require("express");
const request = require("supertest");
const mongoose = require("mongoose");
const config = require("../../config/config");
config.searchProvider = "atlas";
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const router = require("../../routes/user/ProductRoutes");
const { mongoFixture } = require("../setup/mongo");
const { errorHandler } = require("../../middilewares/errorHandler");

mongoFixture();
const app = express();
app.use("/api/users", router);
app.use(errorHandler);
const suggest = q => request(app).get("/api/users/catalog/suggestions").query({ q }).expect(200);

test("Atlas suggestions enforce current taxonomy, preserve offer details and fall back on outage", async () => {
  const parent = await Category.create({ name: "Footwear" });
  const child = await Subcategory.create({ name: "Running Shoes", category: parent.id });
  const product = await Product.create({
    name: "Cloud Runner", brand: "Nexora", description: "Lightweight", price: 100, stock: 1,
    category: parent.id, subCategory: child.id,
    variants: [{ sku: "RUN-RED-42", color: "red", size: ["42"], price: 90, stock: 0 }],
  });
  let offline = false;
  for (const [model, doc] of [[Product, product], [Category, parent], [Subcategory, child]]) {
    const aggregate = model.aggregate.bind(model);
    jest.spyOn(model, "aggregate").mockImplementation(pipeline => {
      if (!pipeline[0].$search) return aggregate(pipeline);
      return {
        option: jest.fn().mockReturnThis(),
        cursor() { return this; },
        close() {},
        async *[Symbol.asyncIterator]() { yield* await this.exec(); },
        async exec() {
          if (offline) throw new mongoose.mongo.MongoNetworkError("fixture outage");
          return [{ ...doc.toObject(), score: 1 }];
        },
      };
    });
  }
  const expected = {
    kind: "product", productId: product.id, variantId: product.variants[0].id,
    name: product.name, detail: "Nexora · red", thumbnail: null, price: 90, inStock: false,
  };
  const response = await suggest("RUN-RED-42");
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body.success).toBe(true);
  expect(response.body.data).toEqual([
    expected,
    { kind: "category", categoryId: parent.id, name: parent.name, thumbnail: null },
    { kind: "subcategory", categoryId: parent.id, subCategoryId: child.id, name: child.name, detail: parent.name },
  ]);
  await Category.updateOne({ _id: parent.id }, { isVisible: false });
  expect((await suggest("RUN-RED-42")).body.data).toEqual([]);
  await Category.updateOne({ _id: parent.id }, { isVisible: true });
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now());
  offline = true;
  expect((await suggest("RUN-RED-42")).body.data).toEqual([expected]);
  offline = false;
  clock.mockReturnValue(Date.now() + 6000);
  expect((await suggest("RUN-RED-42")).body.data).toEqual(response.body.data);
});

test("a matching offer after 60 split-variant hits survives the suggestion limit", async () => {
  const category = await Category.create({ name: "Clothing" });
  const subCategory = await Subcategory.findOne({ category: category.id });
  const base = {
    name: "Jacket", brand: "Nexora", description: "Warm", price: 100,
    category: category.id, subCategory: subCategory.id,
  };
  const split = [{ color: "red", size: ["43"], price: 90 }, { color: "blue", size: ["42"], price: 80 }];
  await Product.insertMany(Array.from({ length: 60 }, (_, i) => ({ ...base, name: "Jacket " + (100 + i), variants: split })));
  const valid = await Product.create({ ...base, variants: [{ color: "red", size: ["42"], price: 75 }] });

  // Substitute only Atlas ranking and score metadata. MongoDB executes the real
  // downstream stages and cursor against distinct, deterministically ordered rows.
  for (const model of [Product, Category, Subcategory]) {
    const aggregate = model.aggregate.bind(model);
    jest.spyOn(model, "aggregate").mockImplementation(pipeline => {
      if (!pipeline[0].$search) return aggregate(pipeline);
      const match = model === Product ? { category: category._id } : { _id: null };
      const stages = pipeline.slice(1).map(stage => stage.$project
        ? { $project: { ...stage.$project, score: { $literal: 1 } } } : stage);
      return aggregate([{ $match: match }, { $sort: { _id: 1 } }, ...stages]);
    });
  }
  const response = await suggest("red 42");
  expect(response.body.data).toEqual([
    expect.objectContaining({ productId: valid.id, variantId: valid.variants[0].id, price: 75 }),
  ]);
});
