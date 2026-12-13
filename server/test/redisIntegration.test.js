const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { after, before, describe, test } = require("node:test");
const express = require("express");
const mongoose = require("mongoose");
const { createClient } = require("redis");
const config = require("../config/config");

config.RazorPay.api_key = "rzp_test_invalid";
config.RazorPay.api_secret = "test-only";

const Product = require("../models/Product");
const Address = require("../models/Address");
const Order = require("../models/Order");
const StockReservation = require("../models/StockReservation");
const ProductService = require("../services/ProductService");
const OrderService = require("../services/Orderservice");
const UserproductService = require("../services/UserproductService");
const ProductsController = require("../controllers/users/productsController");
const { errorHandler } = require("../middilewares/errorHandler");
const { expireReservations } = require("../utils/expireReservations");
const { startRedisIntegration, getReservationHint, mirrorReservation, removeReservationMirror, cachedProductDetail, invalidateAllProducts } = require("../src/redis");
const { isEnabled, run, stopRedis } = require("../src/redis/client");
const cache = require("../src/redis/cache");
const { listKey, listVersion, productEpoch, detailKey, reservationKey } = require("../src/redis/keys");

test("catalog key includes all query fields in a stable order", () => {
  const query = { page: 2, limit: 12, brand: "A,B", category: "shoes", sort: "low", search: "red&blue" };
  assert.equal(listKey("epoch", "version", query),
    "products:list:epoch:version:brand=A%2CB&category=shoes&limit=12&page=2&search=red%26blue&sort=low");
  assert.equal(listKey("epoch", "version", { ...query, ignored: undefined }), listKey("epoch", "version", query));
  assert.notEqual(listKey("epoch", "version", { ...query, subCategory: "other" }), listKey("epoch", "version", query));
  assert.equal(detailKey("ABCD"), detailKey("abcd"));
});

test("product loading works with Redis disabled", async () => {
  assert.equal(isEnabled(), false);
  const fixture = { price: 42 };
  assert.equal(await cachedProductDetail("product", async () => fixture), fixture);
});

const redisPort = process.env.NEXORA_TEST_REDIS_PORT;
const mongoPort = process.env.NEXORA_TEST_MONGO_PORT;

describe("Redis cache and reservation integration", {
  skip: redisPort && mongoPort ? false : "Set both local fixture ports. MongoDB needs a replica set and Redis needs Ex notifications.",
}, () => {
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
    assert.fail("Timed out waiting for fixture");
  }

  before(async () => {
    assert.match(redisPort, /^\d{1,5}$/);
    assert.match(mongoPort, /^\d{1,5}$/);
    await mongoose.connect(`mongodb://127.0.0.1:${mongoPort}`, {
      dbName: `nexora_redis_test_${randomUUID().replaceAll("-", "")}`,
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([Product.init(), Order.init(), StockReservation.init(), Address.init()]);
    url = `redis://127.0.0.1:${redisPort}/14`;
    observer = createClient({ url });
    observer.on("error", () => {});
    await observer.connect();
    startRedisIntegration(url, expireReservations);
    await waitFor(async () => await run("test ping", client => client.ping()) === "PONG");
    await invalidateAllProducts();

    const app = express();
    app.get("/products", ProductsController.getProducts);
    app.get("/product", ProductsController.GetProductbyid);
    app.use(errorHandler);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    product = await Product.create({
      name: "Fixture shoe", description: "Fixture", brand: "Test", price: 150, stock: 1,
      category: new mongoose.Types.ObjectId(), subCategory: new mongoose.Types.ObjectId(),
    });
  });

  after(async () => {
    stopRedis();
    if (observer?.isOpen) observer.destroy();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  async function request(path) {
    const response = await fetch(baseUrl + path);
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload));
    return payload;
  }

  test("HTTP list and detail cache hits preserve body, separate filters and enforce TTLs", async t => {
    const loadList = t.mock.method(UserproductService, "getProducts");
    const loadDetail = t.mock.method(UserproductService, "getProductByid");
    const first = await request("/products?brand=Test&page=1&limit=1");
    assert.equal(first.data[0]._id, product.id);
    assert.deepEqual(await request("/products?limit=1&page=1&brand=Test"), first);
    assert.equal(loadList.mock.callCount(), 1);
    for (const query of ["brand=Other", "page=2", "sort=high", "minprice=200"]) {
      await request("/products?limit=1&" + query);
    }
    assert.equal(loadList.mock.callCount(), 5);
    const firstDetail = await request("/product?id=" + product.id);
    assert.deepEqual(await request("/product?id=" + product.id), firstDetail);
    assert.equal(loadDetail.mock.callCount(), 1);
    assert.ok(await observer.ttl(detailKey(product.id)) > 590);
    const [epoch, version] = await observer.mGet([productEpoch, listVersion]);
    assert.ok(await observer.ttl(listKey(epoch, version, { brand: "Test", limit: 1, page: 1 })) > 290);
  });

  test("prefix deletion matches literal prefixes and leaves neighbouring keys intact", async () => {
    const prefix = `test:${randomUUID()}:[one]:`;
    const other = prefix.replace("[one]", "o");
    await cache.set(prefix + "a", { value: 1 }, 60);
    await cache.set(other + "a", { value: 2 }, 60);
    try {
      await cache.delByPrefix(prefix);
      assert.equal(await cache.get(prefix + "a"), null);
      assert.deepEqual(await cache.get(other + "a"), { value: 2 });
    } finally {
      await cache.del([prefix + "a", other + "a"]);
    }
  });

  test("admin product mutations delete the detail and invalidate all lists", async () => {
    await ProductService.updateProduct(product.id, { price: 175 });
    assert.equal(await observer.exists(detailKey(product.id)), 0);
    assert.equal((await request("/product?id=" + product.id)).data.price, 175);
    assert.equal((await request("/products?limit=1")).data[0].price, 175);
    assert.equal((await request("/products?brand=Test&page=1&limit=1")).data[0].price, 175);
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
      return { price: 175 };
    });
    await started;
    try {
      await ProductService.updateProduct(product.id, { price: 190 });
      assert.equal((await request("/product?id=" + product.id)).data.price, 190);
    } finally {
      finish();
      await staleRead;
    }
    assert.equal((await request("/product?id=" + product.id)).data.price, 190);
  });

  async function buyer() {
    const user = new mongoose.Types.ObjectId();
    const address = await Address.create({
      user, fullName: "Fixture Buyer", phone: "0000000000", address: "Fixture Street",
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
    assert.equal(successes.length, 1);
    assert.equal(attempts.find(result => result.status === "rejected").reason.statusCode, 409);
    const { reservationId, user, orderId } = successes[0].value;
    const key = reservationKey(product.id, user);
    assert.ok(await observer.ttl(key) > 590);
    assert.equal((await getReservationHint(product.id, user)).reservationId, String(reservationId));
    assert.equal((await request("/product?id=" + product.id)).data.stock, 0);
    assert.equal(await StockReservation.countDocuments({ status: "reserved" }), 1);

    // First expire only Redis. Mongo's future deadline must still protect the hold.
    await observer.pExpire(key, 30);
    await waitFor(async () => await observer.exists(key) === 0);
    assert.equal((await getReservationHint(product.id, user)).reservationId, String(reservationId));
    assert.equal((await Product.findById(product.id)).stock, 0);

    // Move the fixture's durable deadline forward, then let Redis emit a real expiry.
    const expiresAt = new Date(Date.now() + 250);
    await StockReservation.updateOne({ _id: reservationId }, { expiresAt });
    await mirrorReservation({ _id: reservationId, user, items: [{ product: product.id }], expiresAt });
    await waitFor(async () => await StockReservation.exists({ _id: reservationId }) === null);
    await expireReservations();
    assert.equal((await Product.findById(product.id)).stock, 1);
    await waitFor(async () => (await request("/product?id=" + product.id)).data.stock === 1);
    assert.equal((await Order.findById(orderId)).orderStatus, "cancelled");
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
    assert.equal((await Product.findById(product.id)).stock, 0);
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
    assert.equal((await getReservationHint(product.id, old.user)).reservationId, String(newer._id));
    await removeReservationMirror(newer);
    assert.equal(await observer.exists(reservationKey(product.id, old.user)), 0);
  });

  test("Redis outage falls back to Mongo and cache invalidation recovers", async () => {
    await request("/product?id=" + product.id);
    await observer.sendCommand(["CLIENT", "PAUSE", "850", "ALL"]);
    await ProductService.updateProduct(product.id, { price: 205 });
    assert.equal((await request("/product?id=" + product.id)).data.price, 205);
    await waitFor(async () => await run("test ping", client => client.ping()) === "PONG");
    assert.equal((await request("/product?id=" + product.id)).data.price, 205);
    assert.equal(JSON.parse(await observer.get(detailKey(product.id))).data.price, 205);

    stopRedis();
    const { checkout, user } = await buyer();
    const { reservationId } = await checkout();
    assert.equal(await observer.exists(reservationKey(product.id, user)), 0);
    assert.equal((await getReservationHint(product.id, user)).reservationId, String(reservationId));
    assert.equal((await request("/product?id=" + product.id)).data.stock, 0);
    await StockReservation.updateOne({ _id: reservationId }, { expiresAt: new Date(0) });
    await expireReservations();
    assert.equal((await request("/product?id=" + product.id)).data.stock, 1);
  });
});
