const mongoose = require("mongoose");
const { once } = require("node:events");
const express = require("express");
const cookieParser = require("cookie-parser");
const Admin = require("../../models/Admin");
const { generateAdminToken } = require("../../utils/jwt");
const adminRouter = require("../../routes/admin/Category");
const { errorHandler } = require("../../middilewares/errorHandler");
const CategoryService = require("../../services/Categoryservice");
const UserproductService = require("../../services/UserproductService");
const ProductService = require("../../services/ProductService");
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");

const { mongoFixture } = require("../setup/mongo");

describe("admin category product counts", () => {
  mongoFixture();
  test("case variants cannot race within a parent but different parents can share names", async () => {
    const firstParent = await Category.create({ name: "Parent One" });
    const other = await Category.create({ name: "Parent Two" });
    const attempts = await Promise.allSettled(["Sports", "sports"].map(name =>
      CategoryService.addSubcategory(firstParent.id, name)));
    expect(attempts.filter(row => row.status === "fulfilled")).toHaveLength(1);
    expect(attempts.find(row => row.status === "rejected").reason.statusCode).toBe(409);
    await CategoryService.addSubcategory(other.id, "sports");
    expect(await Subcategory.countDocuments({ category: { $in: [firstParent.id, other.id] }, name: "General" })).toBe(2);
  });
  let categoryA;
  let categoryB;
  let first;
  let second;
  let destination;

  let admin;

  beforeAll(async () => {
    admin = await Admin.create({ name: "Test Admin", email: "counts@example.com", password: "test-only-password" });
  });

  beforeEach(async () => {
    await Promise.all([Product.deleteMany({}), Subcategory.deleteMany({}), Category.deleteMany({})]);
    [categoryA, categoryB] = await Category.insertMany([
      { name: "Footwear", productCount: 999 }, { name: "Accessories", productCount: 888 },
    ]);
    [first, second, destination] = await Subcategory.insertMany([
      { name: "Sneakers", category: categoryA._id, productCount: 999 },
      { name: "Boots", category: categoryA._id },
      { name: "Other", category: categoryB._id },
    ]);
  });

  function input(name, subCategory = first._id, category = categoryA._id) {
    return { name, description: "Fixture", brand: "Fixture", price: 100, category, subCategory };
  }

  async function expectCounts(category, total, subCounts) {
    const result = await CategoryService.getCategory(category.id);
    expect(result.category.productCount).toBe(total);
    const byName = new Map(result.subCategories.map(sub => [sub.name, sub.productCount]));
    expect(Object.fromEntries(byName)).toEqual(subCounts);
  }

  test("direct storefront reads respect product, category and subcategory visibility", async () => {
    const item = await Product.create(input("Visibility"));
    const read = () => UserproductService.getProductByid(item.id);
    await CategoryService.updateSubcategory(categoryA.id, first.id, { isVisible: false });
    await expect(read()).rejects.toMatchObject({ statusCode: 404 });
    await CategoryService.updateSubcategory(categoryA.id, first.id, { isVisible: true });
    await CategoryService.hideCategory(categoryA.id);
    await expect(read()).rejects.toMatchObject({ statusCode: 404 });
    await CategoryService.unHidecategory(categoryA.id);
    await ProductService.visibleToggle(item.id);
    await expect(read()).rejects.toMatchObject({ statusCode: 404 });
    await ProductService.visibleToggle(item.id);
    expect((await read()).name).toBe("Visibility");
  });

  test("rejects hidden assignments without changing existing associations or counts", async () => {
    await ProductService.addProduct(input("Existing"));
    await Category.updateOne({ _id: categoryA._id }, { isVisible: false });
    await expect(ProductService.addProduct(input("Hidden parent"))).rejects.toThrow(/hidden/i);
    await Category.updateOne({ _id: categoryA._id }, { isVisible: true });
    await Subcategory.updateOne({ _id: first._id }, { isVisible: false });
    await expect(ProductService.addProduct(input("Hidden child"))).rejects.toThrow(/hidden/i);
    const product = await Product.findOne({ name: "Existing" });
    await ProductService.updateProduct(product.id, { price: 120 });
    expect((await Product.findById(product.id)).subCategory).toEqual(first._id);
    await expectCounts(categoryA, 1, { Sneakers: 1, Boots: 0 });
  });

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
    expect(page.categories.length).toBe(8);
    expect(page).toMatchObject({ globalTotal: 11, totalCategries: 11 });
    const lastPage = await CategoryService.getcategories(2, "", "");
    expect(lastPage.globalTotal).toBe(11);
    expect(lastPage.categories).toHaveLength(3);
    expect(page.totalPages).toBe(2);
    const search = await CategoryService.getcategories(1, "Footwear", "notvisible");
    expect(search).toMatchObject({ globalTotal: 11, totalCategries: 1 });
    expect(search.categories[0].productCount).toBe(25);
    expect((await CategoryService.getallcategories()).find(c => c.name === "Footwear").productCount).toBe(25);
    await expectCounts(categoryA, 25, { Sneakers: 22, Boots: 3 });
  });

  test("authenticated category API returns current counts on consecutive requests", async () => {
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
        expect(response.status).toBe(200);
        return (await response.json()).data.category.productCount;
      };
      expect(await read()).toBe(0);
      const added = await Product.create(input("Temporary API fixture"));
      expect(await read()).toBe(1);
      await ProductService.Delete(added.id);
      expect(await read()).toBe(0);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  test("admin creates and refreshes subcategories by parent ID", async () => {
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
      expect(response.status).toBe(200);
      return (await response.json()).data.subCategories;
    };

    try {
      const parent = await Category.create({ name: "Category with default" });
      expect((await list(parent.id)).map(sub => sub.name)).toEqual(["General"]);
      await CategoryService.deleteSubcategory(parent.id, (await list(parent.id))[0]._id);
      await CategoryService.hideCategory(parent.id);
      expect(await list(parent.id)).toEqual([]);

      const created = await add(parent.id, "  Trail Gear  ");
      expect(created.status).toBe(201);
      const { _id: id } = (await created.json()).data;
      expect((await add(parent.id, "trail gear")).status).toBe(409);
      expect((await add(categoryB.id, "Trail Gear")).status).toBe(201);
      expect((await add(parent.id, " ")).status).toBe(400);
      expect((await add(new mongoose.Types.ObjectId(), "Valid name")).status).toBe(404);

      await CategoryService.unHidecategory(parent.id);
      const edit = (category, child, changes) => fetch(`${baseUrl}/${category}/subcategories/${child}`, {
        method: "PATCH", headers, body: JSON.stringify(changes),
      });
      expect((await edit(categoryB.id, id, { name: "Invalid parent" })).status).toBe(404);
      expect((await edit(categoryA.id, first.id, { name: second.name.toLowerCase() })).status).toBe(409);
      for (const body of [{}, { name: " " }, { isVisible: "false" }, { category: categoryB.id }]) {
        expect((await edit(parent.id, id, body)).status).toBe(400);
      }
      expect((await edit(parent.id, id, { name: "Renamed Gear" })).status).toBe(200);
      expect((await Subcategory.findById(id)).slug).toBe("renamed-gear");
      expect((await edit(parent.id, id, { isVisible: false })).status).toBe(200);
      expect((await list(parent.id)).map(sub => [sub.name, sub.isVisible, sub.productCount])).toEqual([["Renamed Gear", false, 0]]);
      expect((await list(categoryB.id)).some(sub => sub._id === id)).toBe(false);
      const tree = await UserproductService.getCategoryTree();
      expect(tree.find(cat => String(cat._id) === parent.id).subCategories).toEqual([]);
      expect((await edit(parent.id, id, { isVisible: true })).status).toBe(200);
      const visible = await UserproductService.getCategoryTree();
      expect(visible.find(cat => String(cat._id) === parent.id).subCategories[0].name).toBe("Renamed Gear");
      const removed = await fetch(`${baseUrl}/subCategory/${parent.id}/${id}`, { method: "DELETE", headers });
      expect(removed.status).toBe(200);
      expect(await list(parent.id)).toEqual([]);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  test("counts legacy relationships once per category and rejects new mismatches", async () => {
    await expect(ProductService.addProduct(input("Mismatch", destination._id))).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    await Product.create(input("Legacy mismatch", destination._id));
    await Product.collection.insertOne({ name: "Legacy subcategory only", subCategory: destination._id });
    await expectCounts(categoryA, 1, { Sneakers: 0, Boots: 0 });
    await expectCounts(categoryB, 2, { Other: 2 });
    expect((await Product.findOne({ name: "Legacy mismatch" })).category.toString()).toBe(categoryA.id);
  });
});
