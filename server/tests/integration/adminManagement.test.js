const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { readFile } = require("node:fs/promises");
const { mongoFixture } = require("../setup/mongo");
const { generateAdminToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const Admin = require("../../models/Admin");
const User = require("../../models/User");
const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const { png } = require("../fixtures/banner");

mongoFixture();
const app = express();
app.use(cookieParser(), require("../../routes/admin/adminUser"), require("../../routes/admin/Products"), errorHandler);
let cookie, parent, child;
beforeAll(async () => {
  const admin = await Admin.create({ name: "Test Admin", email: "management@example.com", password: "TestOnly123!" });
  cookie = "adminToken=" + generateAdminToken({ id: admin.id });
  parent = await Category.create({ name: "Shoes" });
  child = await Subcategory.findOne({ category: parent.id });
});

test("admin search matches across pages with literal text, trimmed input and filters", async () => {
  const read = (url, query) => request(app).get(url).set("Cookie", cookie).query(query).expect(200);
  await User.insertMany(Array.from({ length: 10 }, (_, i) => ({
    name: "Buyer " + i, email: "address" + i + "@example.com", banned: i === 9,
  })));
  const users = async query => (await read("/users/view", query)).body.data.data;
  expect((await users({ page: 2 })).users).toHaveLength(2);
  expect((await users({ search: "  BUYER 9 ", filter: "banned" })).users[0].email).toBe("address9@example.com");
  expect((await users({ search: "ADDRESS9@", filter: "active" })).totalUsers).toBe(0);
  expect((await users({ search: "ADDRESS9@" })).totalUsers).toBe(1);
  await Product.insertMany(Array.from({ length: 10 }, (_, i) => ({
    name: "Runner (" + i + ")", price: i + 1, category: parent.id, subCategory: child.id, description: "Fixture", brand: "Fixture",
  })));
  const products = async query => (await read("/products", query)).body.data.products;
  expect(await products({ page: 2 })).toHaveLength(2);
  expect((await products({ search: "  RUNNER (9) ", filter: parent.id }))[0].price).toBe(10);
  expect(await products({ search: "Runner", filter: child.id })).toHaveLength(0);
});

test("authenticated product multipart upload reaches storage and persists its image URL", async () => {
  const upload = jest.spyOn(require("cloudinary").v2.uploader, "upload").mockImplementation(async file => {
    expect(await readFile(file)).toEqual(png);
    return { secure_url: upload.mock.calls.length === 1 ? "https://test.invalid/item.png" : "https://test.invalid/new.png" };
  });
  try {
    await request(app).post("/products").set("Cookie", cookie)
      .field({ name: "Catalog product", description: "Catalog description", brand: "Example",
        price: "10.5", stock: "5", category: parent.id, subCategory: child.id, size: '["S","M"]' })
      .attach("images", png, "product.png").expect(201);
    expect(upload).toHaveBeenCalledTimes(1);
    const product = await Product.findOne({ name: "Catalog product" });
    expect(product.images).toEqual(["https://test.invalid/item.png"]);
    const edit = () => request(app).patch("/products/" + product.id).set("Cookie", cookie)
      .field({ name: product.name, brand: product.brand, description: product.description, price: "10.50" });
    await edit().attach("images", png, "replacement.png").expect(200);
    await edit().expect(200);
    expect(upload).toHaveBeenCalledTimes(2);
    const storefront = await require("../../services/UserproductService").getProductByid(product.id);
    expect(storefront.images).toEqual(["https://test.invalid/new.png"]);
    const path = "/products/" + product.id;
    await request(app).post(path + "/variant").set("Cookie", cookie)
      .field({ color: "blue", price: "12", stock: "2" }).expect(201);
    const updated = await Product.findById(product.id);
    await request(app).delete(path + "/" + updated.variants[0].id).set("Cookie", cookie).expect(200);
    expect((await Product.findById(product.id)).variants).toHaveLength(0);
    await request(app).delete(path).set("Cookie", cookie).expect(200);
    expect(await Product.exists({ _id: product.id })).toBeNull();
  } finally {
    upload.mockRestore();
  }
});

test("decimal edits and matching visible category pairs persist on the next product read", async () => {
  const target = await Category.create({ name: "Sports" });
  const sub = await Subcategory.findOne({ category: target.id });
  const fields = { name: "Training shoe", description: "Fixture", brand: "Example", price: "10.01" };
  const item = await Product.create({ ...fields, category: parent.id, subCategory: child.id });
  const path = "/products/" + item.id;
  const edit = values => request(app).patch(path).set("Cookie", cookie).field({ ...fields, ...values });
  for (const price of ["", "-1", "NaN", "Infinity", "1.123"]) await edit({ price }).expect(400);
  await edit({ category: target.id }).expect(400);
  await edit({ category: target.id, subCategory: child.id }).expect(400);
  const pair = { category: target.id, subCategory: sub.id };
  await Subcategory.updateOne({ _id: sub.id }, { isVisible: false });
  await edit(pair).expect(400);
  await Subcategory.updateOne({ _id: sub.id }, { isVisible: true });
  await Category.updateOne({ _id: target.id }, { isVisible: false });
  await edit(pair).expect(400);
  expect((await Product.findById(item.id)).category).toEqual(parent._id);
  await Category.updateOne({ _id: target.id }, { isVisible: true });
  await edit({ ...pair, price: "19.99" }).expect(200);
  const response = await request(app).get(path).set("Cookie", cookie).expect(200);
  expect(response.body.data).toMatchObject({
    price: 19.99, category: { _id: target.id }, subCategory: { _id: sub.id },
  });
});
