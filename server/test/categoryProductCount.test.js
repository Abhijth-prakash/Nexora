const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { after, before, describe, test } = require("node:test");
const mongoose = require("mongoose");
const { once } = require("node:events");
const express = require("express");
const cookieParser = require("cookie-parser");
const config = require("../config/config");
const Admin = require("../models/Admin");
const { generateAdminToken } = require("../utils/jwt");
const adminRouter = require("../routes/admin/Category");
const { errorHandler } = require("../middilewares/errorHandler");
const CategoryService = require("../services/Categoryservice");
const UserproductService = require("../services/UserproductService");
const ProductService = require("../services/ProductService");
const Product = require("../models/Product");
const { Category, Subcategory } = require("../models/Category");

const mongoPort = process.env.CATEGORY_COUNT_TEST_MONGO_PORT;
describe("admin category product counts", { skip: !mongoPort }, () => {
  let categoryA;
  let categoryB;
  let first;
  let second;
  let destination;

  before(async () => {
    assert.match(mongoPort, /^\d{1,5}$/);
    await mongoose.connect(`mongodb://127.0.0.1:${mongoPort}`, {
      dbName: `nexora_count_test_${randomUUID().replaceAll("-", "")}`,
      serverSelectionTimeoutMS: 5000,
    });
    [categoryA, categoryB] = await Category.insertMany([
      { name: "Footwear", productCount: 999 }, { name: "Accessories", productCount: 888 },
    ]);
    [first, second, destination] = await Subcategory.insertMany([
      { name: "Sneakers", category: categoryA._id, productCount: 999 },
      { name: "Boots", category: categoryA._id },
      { name: "Other", category: categoryB._id },
    ]);
  });

  after(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  function input(name, subCategory = first._id, category = categoryA._id) {
    return { name, description: "Fixture", brand: "Fixture", price: 100, category, subCategory };
  }

  async function expectCounts(category, total, subCounts) {
    const result = await CategoryService.getCategory(category.id);
    assert.equal(result.category.productCount, total);
    const byName = new Map(result.subCategories.map(sub => [sub.name, sub.productCount]));
    assert.deepEqual(Object.fromEntries(byName), subCounts);
  }

  test("reads current products across pages and catalog mutations", async () => {
    await expectCounts(categoryA, 0, { Sneakers: 0, Boots: 0 });
    await ProductService.addProduct(input("Runner"));
    const product = await Product.findOne({ name: "Runner" });
    await expectCounts(categoryA, 1, { Sneakers: 1, Boots: 0 });
    for (const color of ["black", "blue", "green", "yellow", "orange"]) {
      await ProductService.addVariant(product.id, { color, price: 100, stock: 0, rating: 0 });
    }
    await expectCounts(categoryA, 1, { Sneakers: 1, Boots: 0 });

    await Product.insertMany([input("Road"), input("Trail")]);
    await expectCounts(categoryA, 3, { Sneakers: 3, Boots: 0 });
    await Product.insertMany(Array.from({ length: 4 }, (_, i) => input(`Boot ${i}`, second._id)));
    await expectCounts(categoryA, 7, { Sneakers: 3, Boots: 4 });

    await ProductService.visibleToggle(product.id);
    await ProductService.updateProduct(product.id, { price: 200, stock: 0 });
    const variant = (await Product.findById(product.id)).variants[0];
    await ProductService.deleteVariant(product.id, variant.id);
    await CategoryService.hideCategory(categoryA.id);
    await Subcategory.updateOne({ _id: first._id }, { isVisible: false });
    await expectCounts(categoryA, 7, { Sneakers: 3, Boots: 4 });

    await Product.updateOne({ _id: product.id }, { subCategory: second._id });
    await expectCounts(categoryA, 7, { Sneakers: 2, Boots: 5 });
    const boot = await Product.findOne({ name: "Boot 0" });
    await ProductService.Delete(boot.id);
    await expectCounts(categoryA, 6, { Sneakers: 2, Boots: 4 });
    await Product.updateOne({ _id: product.id }, { category: categoryB._id, subCategory: destination._id });
    await expectCounts(categoryA, 5, { Sneakers: 2, Boots: 3 });
    await expectCounts(categoryB, 1, { Other: 1 });

    await Product.insertMany(Array.from({ length: 20 }, (_, i) => input(`Listing ${i}`)));
    await Category.insertMany(Array.from({ length: 9 }, (_, i) => ({ name: `Fixture empty ${i}` })));
    const page = await CategoryService.getcategories(1, "", "");
    assert.equal(page.categories.length, 8);
    assert.equal(page.totalPages, 2);
    const search = await CategoryService.getcategories(1, "Footwear", "notvisible");
    assert.equal(search.categories[0].productCount, 25);
    assert.equal((await CategoryService.getallcategories()).find(c => c.name === "Footwear").productCount, 25);
    await expectCounts(categoryA, 25, { Sneakers: 22, Boots: 3 });
  });

  test("authenticated category API returns current counts on consecutive requests", async () => {
    config.JWT.ADMIN_SECRET = "category-count-test-only";
    const admin = await Admin.create({ name: "Test Admin", email: "counts@example.com", password: "test-only-password" });
    const app = express();
    app.use(cookieParser());
    app.use("/api/admin", adminRouter);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const path = `http://127.0.0.1:${server.address().port}/api/admin/category/${categoryA.id}`;
      const headers = { cookie: `adminToken=${generateAdminToken({ id: admin.id, email: admin.email })}` };
      const read = async () => {
        const response = await fetch(path, { headers });
        assert.equal(response.status, 200);
        return (await response.json()).data.category.productCount;
      };
      assert.equal(await read(), 25);
      const added = await Product.create(input("Temporary API fixture"));
      assert.equal(await read(), 26);
      await ProductService.Delete(added.id);
      assert.equal(await read(), 25);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  test("admin creates and refreshes subcategories by parent ID", async () => {
    config.JWT.ADMIN_SECRET = "category-count-test-only";
    const admin = await Admin.findOne({ email: "counts@example.com" });
    const app = express();
    app.use(cookieParser(), express.json());
    app.use("/api/admin", adminRouter);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin/category`;
    const headers = {
      cookie: `adminToken=${generateAdminToken({ id: admin.id, email: admin.email })}`,
      "Content-Type": "application/json",
    };
    const add = (parent, name) => fetch(`${baseUrl}/${parent}/subcategories`, {
      method: "POST", headers, body: JSON.stringify({ name }),
    });
    const list = async parent => {
      const response = await fetch(`${baseUrl}/${parent}`, { headers });
      assert.equal(response.status, 200);
      return (await response.json()).data.subCategories;
    };

    try {
      const parent = await Category.create({ name: "Category with default" });
      assert.deepEqual((await list(parent.id)).map(sub => sub.name), ["General"]);
      await CategoryService.deleteSubcategory(parent.id, (await list(parent.id))[0]._id);
      await CategoryService.hideCategory(parent.id);
      assert.deepEqual(await list(parent.id), []);

      const created = await add(parent.id, "  Trail Gear  ");
      assert.equal(created.status, 201);
      const { _id: id } = (await created.json()).data;
      assert.equal((await add(parent.id, "trail gear")).status, 409);
      assert.equal((await add(categoryB.id, "Trail Gear")).status, 201);
      assert.equal((await add(parent.id, " ")).status, 400);
      assert.equal((await add(new mongoose.Types.ObjectId(), "Valid name")).status, 404);

      await CategoryService.unHidecategory(parent.id);
      const child = await Subcategory.findById(id);
      child.name = "Renamed Gear";
      child.isVisible = false;
      await child.save();
      assert.deepEqual((await list(parent.id)).map(sub => [sub.name, sub.isVisible, sub.productCount]),
        [["Renamed Gear", false, 0]]);
      assert.equal((await list(categoryB.id)).some(sub => sub._id === id), false);
      const tree = await UserproductService.getCategoryTree();
      assert.deepEqual(tree.find(cat => String(cat._id) === parent.id).subCategories, []);
      const removed = await fetch(`${baseUrl}/subCategory/${parent.id}/${id}`, { method: "DELETE", headers });
      assert.equal(removed.status, 200);
      assert.deepEqual(await list(parent.id), []);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  test("counts legacy relationships once per category and rejects new mismatches", async () => {
    await assert.rejects(ProductService.addProduct(input("Mismatch", destination._id)), {
      code: "VALIDATION_ERROR",
    });
    await Product.create(input("Legacy mismatch", destination._id));
    await Product.collection.insertOne({ name: "Legacy subcategory only", subCategory: destination._id });
    await expectCounts(categoryA, 26, { Sneakers: 22, Boots: 3 });
    await expectCounts(categoryB, 3, { Other: 3, "Trail Gear": 0 });
    assert.equal((await Product.findOne({ name: "Legacy mismatch" })).category.toString(), categoryA.id);
  });
});
