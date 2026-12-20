if (process.env.NEXORA_TEST_REDIS_PORT) jest.dontMock("redis");

const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const express = require("express");
const mongoose = require("mongoose");
const { createClient } = require("redis");
const config = require("../../config/config");

config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";

const Product = require("../../models/Product");
const Review = require("../../models/Review");
const Address = require("../../models/Address");
const Order = require("../../models/Order");
const StockReservation = require("../../models/StockReservation");
const ProductService = require("../../services/ProductService");
const OrderService = require("../../services/Orderservice");
const UserproductService = require("../../services/UserproductService");
const ProductsController = require("../../controllers/users/productsController");
const { errorHandler } = require("../../middilewares/errorHandler");
const { expireReservations } = require("../../utils/expireReservations");
const { startRedisIntegration, getReservationHint, mirrorReservation, removeReservationMirror, cachedProductDetail, invalidateAllProducts } = require("../../src/redis");
const { run, stopRedis } = require("../../src/redis/client");
const cache = require("../../src/redis/cache");
const { listKey, listVersion, productEpoch, detailKey, reservationKey } = require("../../src/redis/keys");

const { mongoFixture } = require("../setup/mongo");
const redisPort = process.env.NEXORA_TEST_REDIS_PORT;
const describeRedis = redisPort ? describe : describe.skip;

describeRedis("Redis cache and reservation integration", () => {
  mongoFixture({ replicaSet: true });
  let observer;
  let server;
  let baseUrl;
  let product;
  let url;

  async function waitFor(check) {
    for (let attempts = 0; attempts < 70; attempts++) {
      if (await check()) return;
      await delay(50);
    }
    throw new Error("Timed out waiting for fixture");
  }

  beforeAll(async () => {
    expect(redisPort).toMatch(/^\d{1,5}$/);
    await Promise.all([Product.init(), Order.init(), StockReservation.init(), Address.init()]);
    url = `redis://127.0.0.1:${redisPort}/14`;
    observer = createClient({ url, socket: { connectTimeout: 1000, reconnectStrategy: false } });
    observer.on("error", () => {});
    await observer.connect();
    startRedisIntegration(url, expireReservations);
    await waitFor(async () => await run("test ping", client => client.ping()) === "PONG");
    await invalidateAllProducts();

    const app = express();
    app.get("/catalog/facets", ProductsController.getCatalogFacets);
    app.get("/products", ProductsController.getProducts);
    app.get("/product", ProductsController.GetProductbyid);
    app.use(errorHandler);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(async () => {
    await Promise.all([Product.deleteMany({}), StockReservation.deleteMany({}), Address.deleteMany({}), Order.deleteMany({})]);
    startRedisIntegration(url, expireReservations);
    await waitFor(async () => await run("test ping", client => client.ping()) === "PONG");
    await invalidateAllProducts();
    product = await Product.create({
      name: "Fixture shoe", description: "Fixture", brand: "Test", price: 150, stock: 1,
      category: new mongoose.Types.ObjectId(), subCategory: new mongoose.Types.ObjectId(),
    });
  });

  afterAll(async () => {
    stopRedis();
    if (observer?.isOpen) observer.destroy();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
  });

  async function request(path) {
    const response = await fetch(baseUrl + path);
    const payload = await response.json();
    expect(response.status).toBe(200);
    return payload;
  }

  test("HTTP list and detail cache hits preserve body, separate filters and enforce TTLs", async () => {
    const loadList = jest.spyOn(UserproductService, "getProducts");
    const loadDetail = jest.spyOn(UserproductService, "getProductByid");
    const first = await request("/products?brand=Test&page=1&limit=1");
    expect(first.data[0]._id).toBe(product.id);
    expect(await request("/products?limit=1&page=1&brand=Test")).toEqual(first);
    expect(loadList).toHaveBeenCalledTimes(1);
    for (const query of ["brand=Other", "page=2", "sort=high", "minprice=200"]) {
      await request("/products?limit=1&" + query);
    }
    expect(loadList).toHaveBeenCalledTimes(5);
    const firstDetail = await request("/product?id=" + product.id);
    expect(await request("/product?id=" + product.id)).toEqual(firstDetail);
    expect(loadDetail).toHaveBeenCalledTimes(1);
    expect(await observer.ttl(detailKey(product.id))).toBeGreaterThan(590);
    const [epoch, version] = await observer.mGet([productEpoch, listVersion]);
    expect(await observer.ttl(listKey(epoch, version, { brand: "Test", limit: 1, page: 1 }))).toBeGreaterThan(290);
  });

  test("prefix deletion matches literal prefixes and leaves neighbouring keys intact", async () => {
    const prefix = `test:${randomUUID()}:[one]:`;
    const other = prefix.replace("[one]", "o");
    await cache.set(prefix + "a", { value: 1 }, 60);
    await cache.set(other + "a", { value: 2 }, 60);
    try {
      await cache.delByPrefix(prefix);
      expect(await cache.get(prefix + "a")).toBe(null);
      expect(await cache.get(other + "a")).toEqual({ value: 2 });
    } finally {
      await cache.del([prefix + "a", other + "a"]);
    }
  });

  test("admin product mutations delete the detail and invalidate all lists", async () => {
    expect((await request("/product?id=" + product.id)).data.price).toBe(150);
    expect((await request("/products?limit=1")).data[0].price).toBe(150);
    const { Category, Subcategory } = require("../../models/Category");
    const { syncEntity } = require("../../src/elasticsearch/catalogIndex");
    const { watchCatalog } = require("../../src/elasticsearch/catalogChanges");
    const { affectsSearch } = require("../../src/elasticsearch/catalogSync");
    const parent = await Category.create({ name: "Footwear" });
    const child = await Subcategory.findOne({ category: parent.id });
    const stream = watchCatalog(mongoose.connection.db);
    try {
      await stream.tryNext();
      await ProductService.updateProduct(product.id, {
        price: 175.25, category: parent.id, subCategory: child.id,
      });
      const event = await stream.tryNext();
      expect(event.documentKey._id).toEqual(product._id);
      expect(affectsSearch(event, "product")).toBe(true);
      const client = {
        bulk: jest.fn().mockResolvedValue({ errors: false }),
        deleteByQuery: jest.fn().mockResolvedValue({}),
      };
      await syncEntity(client, "test-catalog", "product", event.documentKey._id);
      expect(client.bulk.mock.calls[0][0].operations[1]).toMatchObject({
        categoryId: parent.id, subCategoryId: child.id,
      });
    } finally {
      await stream.close();
    }
    expect(await observer.exists(detailKey(product.id))).toBe(0);
    expect((await request("/product?id=" + product.id)).data.price).toBe(175.25);
    expect((await request("/products?limit=1")).data[0]).toMatchObject({
      price: 175.25, category: { name: parent.name }, subCategory: { name: child.name },
    });
    const categories = require("../../services/Categoryservice");
    await categories.updateSubcategory(parent.id, child.id, { isVisible: false });
    expect((await fetch(baseUrl + "/product?id=" + product.id)).status).toBe(404);
    expect((await request("/products?limit=1")).data).toEqual([]);
    await categories.updateSubcategory(parent.id, child.id, { name: "Walking", isVisible: true });
    expect((await request("/product?id=" + product.id)).data.subCategory.name).toBe("Walking");
    await categories.UpdateCategory({ name: "New footwear" }, parent.id);
    expect((await request("/products?limit=1")).data[0].category.name).toBe("New footwear");
    expect((await request("/products?brand=Test&page=1&limit=1")).data[0].price).toBe(175.25);
  });

  test("review writes invalidate cached detail and list ratings and catalog facets follow price edits", async () => {
    expect((await request("/product?id=" + product.id)).data.numReviews).toBe(0);
    expect((await request("/products?limit=1")).data[0].rating).toBe(0);
    expect((await request("/catalog/facets")).data.maxPrice).toBe(150);
    const review = await Review.create({ product: product.id, user: new mongoose.Types.ObjectId(), rating: 5 });
    expect(await observer.exists(detailKey(product.id))).toBe(0);
    expect((await request("/product?id=" + product.id)).data).toMatchObject({ rating: 5, numReviews: 1 });
    expect((await request("/products?limit=1")).data[0]).toMatchObject({ rating: 5, numReviews: 1 });
    await Review.findOneAndUpdate({ _id: review.id }, { rating: 3 }, { returnDocument: "after" });
    expect((await request("/products?limit=1")).data[0]).toMatchObject({ rating: 3, numReviews: 1 });
    await ProductService.updateProduct(product.id, { price: 86999 });
    expect((await request("/catalog/facets")).data.maxPrice).toBe(86999);
  });

  test("a Mongo load already in flight cannot make its stale price visible after invalidation", async () => {
    await observer.del(detailKey(product.id));
    let begin;
    let finish;
    const started = new Promise(resolve => { begin = resolve; });
    const paused = new Promise(resolve => { finish = resolve; });
    const staleRead = cachedProductDetail(product.id, async () => {
      begin();
      await paused;
      return { price: 150 };
    });
    await started;
    try {
      await ProductService.updateProduct(product.id, { price: 190 });
      expect((await request("/product?id=" + product.id)).data.price).toBe(190);
    } finally {
      finish();
      await staleRead;
    }
    expect((await request("/product?id=" + product.id)).data.price).toBe(190);
  });

  async function buyer() {
    const user = new mongoose.Types.ObjectId();
    const address = await Address.create({
      user, fullName: "Fixture Buyer", phone: "9876543210", address: "Fixture Street",
      country: "India", city: "Fixture", state: "Fixture", zipCode: "123456",
    });
    return {
      user,
      checkout: () => OrderService.GenerateOrder(user, {
        addressId: address.id, isBuyNow: true, buyNowItem: { productId: product.id, quantity: 1 },
      }),
    };
  }

  test("Mongo grants the last unit once and the Redis expiry event restores it once", async () => {
    const buyers = await Promise.all([buyer(), buyer()]);
    const attempts = await Promise.allSettled(buyers.map(entry => entry.checkout()));
    const successes = attempts.filter(result => result.status === "fulfilled");
    expect(successes.length).toBe(1);
    expect(attempts.find(result => result.status === "rejected").reason.statusCode).toBe(409);
    const { reservationId, user, orderId } = successes[0].value;
    const key = reservationKey(product.id, user);
    expect(await observer.ttl(key)).toBeGreaterThan(590);
    expect((await getReservationHint(product.id, user)).reservationId).toBe(String(reservationId));
    expect((await request("/product?id=" + product.id)).data.stock).toBe(0);
    expect(await StockReservation.countDocuments({ status: "reserved" })).toBe(1);

    // First expire only Redis. Mongo's future deadline must still protect the hold.
    await observer.pExpire(key, 30);
    await waitFor(async () => await observer.exists(key) === 0);
    expect((await getReservationHint(product.id, user)).reservationId).toBe(String(reservationId));
    expect((await Product.findById(product.id)).stock).toBe(0);

    // Move the fixture's durable deadline forward, then let Redis emit a real expiry.
    const expiresAt = new Date(Date.now() + 250);
    await StockReservation.updateOne({ _id: reservationId }, { expiresAt });
    await mirrorReservation({ _id: reservationId, user, items: [{ product: product.id }], expiresAt });
    await waitFor(async () => await StockReservation.exists({ _id: reservationId }) === null);
    await expireReservations();
    expect((await Product.findById(product.id)).stock).toBe(1);
    await waitFor(async () => (await request("/product?id=" + product.id)).data.stock === 1);
    expect((await Order.findById(orderId)).orderStatus).toBe("cancelled");
  });

  test("an expiry event cannot return stock after payment has settled", async () => {
    const { checkout, user } = await buyer();
    const { reservationId, orderId } = await checkout();
    const expiresAt = new Date(Date.now() + 200);
    await Order.updateOne({ _id: orderId }, { paymentStatus: "paid" });
    await StockReservation.updateOne({ _id: reservationId }, { expiresAt });
    await mirrorReservation({ _id: reservationId, user, items: [{ product: product.id }], expiresAt });
    await waitFor(async () => await observer.exists(reservationKey(product.id, user)) === 0);
    await expireReservations();
    expect((await Product.findById(product.id)).stock).toBe(0);
    // The fixture performs the existing payment flow's subsequent delete.
    await StockReservation.deleteOne({ _id: reservationId });
    await ProductService.updateProduct(product.id, { stock: 1 });
  });

  test("old cleanup cannot delete a newer reservation mirror", async () => {
    const old = {
      _id: new mongoose.Types.ObjectId(), user: new mongoose.Types.ObjectId(),
      items: [{ product: product.id }], expiresAt: new Date(Date.now() + 60_000),
    };
    const newer = { ...old, _id: new mongoose.Types.ObjectId() };
    await mirrorReservation(old);
    await mirrorReservation(newer);
    await removeReservationMirror(old);
    expect((await getReservationHint(product.id, old.user)).reservationId).toBe(String(newer._id));
    await removeReservationMirror(newer);
    expect(await observer.exists(reservationKey(product.id, old.user))).toBe(0);
  });

  test("shares contact submission limits across store instances and falls back to local counts", async () => {
    const RedisRateLimitStore = require("../../src/redis/rateLimitStore");
    const stores = [new RedisRateLimitStore("contact"), new RedisRateLimitStore("contact")];
    const ip = `test:${randomUUID()}`;
    for (const store of stores) store.init({ windowMs: 15 * 60_000 });
    try {
      const hits = await Promise.all(Array.from({ length: 6 }, (_, i) => stores[i % 2].increment(ip)));
      expect(hits.map(result => result.totalHits).sort()).toEqual([1, 2, 3, 4, 5, 6]);
      expect(await observer.pTTL(stores[0].key(ip))).toBeGreaterThan(890_000);
      stopRedis();
      expect((await stores[0].increment(ip)).totalHits).toBe(4);
    } finally {
      await observer.del(stores[0].key(ip));
      for (const store of stores) store.shutdown();
    }
  });

  test("Redis outage falls back to Mongo and cache invalidation recovers", async () => {
    await request("/product?id=" + product.id);
    await observer.sendCommand(["CLIENT", "PAUSE", "850", "ALL"]);
    await ProductService.updateProduct(product.id, { price: 205 });
    expect((await request("/product?id=" + product.id)).data.price).toBe(205);
    await waitFor(async () => await run("test ping", client => client.ping()) === "PONG");
    expect((await request("/product?id=" + product.id)).data.price).toBe(205);
    expect(JSON.parse(await observer.get(detailKey(product.id))).data.price).toBe(205);

    stopRedis();
    const { checkout, user } = await buyer();
    const { reservationId } = await checkout();
    expect(await observer.exists(reservationKey(product.id, user))).toBe(0);
    expect((await getReservationHint(product.id, user)).reservationId).toBe(String(reservationId));
    expect((await request("/product?id=" + product.id)).data.stock).toBe(0);
    await StockReservation.updateOne({ _id: reservationId }, { expiresAt: new Date(0) });
    await expireReservations();
    expect((await request("/product?id=" + product.id)).data.stock).toBe(1);
  });
});
