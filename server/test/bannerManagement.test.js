const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { access } = require("node:fs/promises");
const { after, before, beforeEach, describe, test } = require("node:test");
const cookieParser = require("cookie-parser");
const express = require("express");
const mongoose = require("mongoose");
const cloudinary = require("cloudinary").v2;
const config = require("../config/config");

config.JWT.ADMIN_SECRET = "banner-integration-admin-test-only";
config.JWT.USER_SECRET = "banner-integration-user-test-only";

const { generateAdminToken, generateUserToken } = require("../utils/jwt");
const { errorHandler, notFound } = require("../middilewares/errorHandler");
const Banner = require("../models/Banner");
const Admin = require("../models/Admin");
const BannerService = require("../services/BannerService");
const adminRouter = require("../routes/admin/Banners");
const publicRouter = require("../routes/user/BannerRoutes");

const missingId = "000000000000000000000002";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT9sAAAAASUVORK5CYII=",
  "base64"
);

function uploadForm(fields = {}, file) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  if (file) form.append("image", file, "banner.png");
  return form;
}

const image = new Blob([png], { type: "image/png" });
const oldImage = { url: "https://test.invalid/old.png", public_id: "old-image" };
const providerFailure = { http_code: 503, message: "private-provider-details" };

function mockImages(t) {
  const uploaded = [];
  const removed = [];
  t.mock.method(cloudinary.uploader, "upload", async (path, options) => {
    await access(path);
    assert.equal(options.overwrite, false);
    assert.equal(options.resource_type, "image");
    uploaded.push({ path, id: options.public_id });
    return { secure_url: `https://test.invalid/${options.public_id}.png`, public_id: options.public_id };
  });
  t.mock.method(cloudinary.uploader, "destroy", async id => {
    removed.push(id);
    return { result: "ok" };
  });
  return { uploaded, removed };
}

test("banner schema requires a title and both image fields", async () => {
  const banner = new Banner({ title: " x ", image: { url: oldImage.url } });
  await assert.rejects(banner.validate(), error => {
    assert.deepEqual(Object.keys(error.errors).sort(), ["image.public_id", "title"]);
    return true;
  });
});

test("creation failure cleans up the uploaded image and propagates the error", async t => {
  const { uploaded, removed } = mockImages(t);
  t.mock.method(Banner.prototype, "save", async () => { throw new Error("database write failed"); });
  await assert.rejects(
    BannerService.addBanner({ title: "Summer" }, { path: __filename }),
    /database write failed/
  );
  assert.deepEqual(removed, [uploaded[0].id]);
});

test("a write with an unknown outcome retains the replacement and original images", async t => {
  const { uploaded, removed } = mockImages(t);
  const error = new mongoose.mongo.MongoNetworkError("lost connection during write");
  t.mock.method(Banner, "findById", async () => new Banner({ title: "Summer", image: oldImage }));
  t.mock.method(Banner.prototype, "save", async () => { throw error; });

  await assert.rejects(BannerService.updateBanner(missingId, {}, { path: __filename }), error);
  assert.equal(uploaded.length, 1);
  assert.deepEqual(removed, []);
});

test("post-write Cloudinary cleanup failure preserves the successful update", async t => {
  mockImages(t);
  t.mock.method(cloudinary.uploader, "destroy", async () => { throw providerFailure; });
  const banner = new Banner({ title: "Summer", image: oldImage });
  t.mock.method(Banner, "findById", async () => banner);
  t.mock.method(banner, "save", async () => banner);

  const updated = await BannerService.updateBanner(banner.id, {}, { path: __filename });
  assert.notEqual(updated.image.public_id, oldImage.public_id);
});

const mongoPort = process.env.BANNER_TEST_MONGO_PORT;

describe("banner HTTP integration with isolated MongoDB", {
  skip: mongoPort ? false : "Set BANNER_TEST_MONGO_PORT to the port of a local test mongod",
}, () => {
  let server;
  let baseUrl;
  let adminCookie;
  let userCookie;

  before(async () => {
    assert.match(mongoPort, /^\d{1,5}$/);
    await mongoose.connect(`mongodb://127.0.0.1:${mongoPort}`, {
      dbName: `nexora_banner_test_${randomUUID().replaceAll("-", "")}`,
      serverSelectionTimeoutMS: 5000,
    });
    await Banner.init();
    const admin = await Admin.create({ name: "Test Admin", email: "test@example.com", password: "test-only-password" });
    adminCookie = `adminToken=${generateAdminToken({ id: admin.id, email: admin.email })}`;
    userCookie = `userToken=${generateUserToken({ id: missingId })}`;

    const app = express();
    app.use(cookieParser(), express.json());
    app.use("/api/admin", adminRouter);
    app.use("/api/users", publicRouter);
    app.use(notFound, errorHandler);
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  after(async () => {
    try {
      if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  beforeEach(() => Banner.deleteMany({}));

  async function request(path, { method = "GET", body, cookie = adminCookie, headers = {} } = {}) {
    if (cookie) headers.cookie = cookie;
    if (body && !(body instanceof FormData) && typeof body !== "string") {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const response = await fetch(baseUrl + path, { method, body, headers });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }

  function seed(title, isVisible = true, createdAt) {
    return Banner.create({ title, isVisible, image: oldImage, createdAt });
  }

  function assertSuccess(response, status = 200) {
    assert.equal(response.status, status, JSON.stringify(response.body));
    assert.equal(response.body.success, true);
    return response.body.data;
  }

  function assertError(response, status) {
    assert.equal(response.status, status, JSON.stringify(response.body));
    assert.equal(response.body.success, false);
    assert.equal(response.body.error.statusCode, status);
    assert.doesNotMatch(JSON.stringify(response.body), /private-provider-details|private-db-details/);
  }

  test("every admin endpoint rejects a guest or user session", async () => {
    for (const cookie of ["", userCookie]) {
      for (const [method, path] of [
        ["GET", "/admin/banners"],
        ["POST", "/admin/banners"],
        ["PATCH", `/admin/banners/${missingId}`],
        ["PATCH", `/admin/banners/${missingId}/visible`],
      ]) {
        assertError(await request(path, { method, cookie }), 401);
      }
    }
  });

  test("creation persists a validated multipart title, image and visibility and removes the temporary file", async t => {
    const { uploaded, removed } = mockImages(t);
    const data = assertSuccess(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: "  Summer  ", isVisible: "false" }, image),
    }), 201);
    const persisted = await Banner.findById(data._id);
    assert.equal(persisted.title, "Summer");
    assert.equal(persisted.isVisible, false);
    assert.equal(persisted.image.public_id, uploaded[0].id);
    assert.deepEqual(removed, []);

    await assert.rejects(access(uploaded[0].path), { code: "ENOENT" });
  });

  test("invalid, malformed and oversized creation requests never reach Cloudinary", async t => {
    const { uploaded } = mockImages(t);
    const cases = [
      [uploadForm({ title: "Summer" }), 400],
      [uploadForm({}, image), 400],
      [uploadForm({ title: " x " }, image), 400],
      [uploadForm({ title: "a".repeat(101) }, image), 400],
      [uploadForm({ title: "Summer", isVisible: "yes" }, image), 400],
      [uploadForm({ title: "Summer", unexpected: "value" }, image), 400],
      [uploadForm({ title: "Summer" }, new Blob(["text"], { type: "text/plain" })), 400],
      [uploadForm({ title: "Summer" }, new Blob(["fake"], { type: "image/png" })), 400],
      [uploadForm({ title: "Summer" }, new Blob([png, Buffer.alloc(5 * 1024 * 1024)], { type: "image/png" })), 413],
    ];
    for (const [body, status] of cases) {
      assertError(await request("/admin/banners", { method: "POST", body }), status);
    }
    assertError(await request("/admin/banners", {
      method: "POST", body: "--incomplete", headers: { "Content-Type": "multipart/form-data; boundary=sample" },
    }), 400);
    assert.deepEqual(uploaded, []);
  });

  test("creation upload failure returns 503 and leaves the database unchanged", async t => {
    t.mock.method(cloudinary.uploader, "upload", async () => { throw providerFailure; });
    assertError(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: "Summer" }, image),
    }), 503);
    assert.equal(await Banner.countDocuments(), 0);
  });

  test("creation database failure returns 500 and removes the unreferenced upload", async t => {
    const { uploaded, removed } = mockImages(t);
    t.mock.method(Banner.collection, "insertOne", async () => { throw new Error("private-db-details"); });
    assertError(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: "Summer" }, image),
    }), 500);
    assert.equal(await Banner.countDocuments(), 0);
    assert.deepEqual(removed, [uploaded[0].id]);
  });

  test("supports title-only, image-only and combined updates in sequence", async t => {
    const { uploaded, removed } = mockImages(t);
    const seeded = await seed("Original");
    const path = `/admin/banners/${seeded.id}`;
    const titleOnly = assertSuccess(await request(path, { method: "PATCH", body: { title: "New title" } }));
    assert.equal(titleOnly.title, "New title");
    assert.equal(titleOnly.image.public_id, oldImage.public_id);
    assert.deepEqual(removed, []);
    const imageOnly = assertSuccess(await request(path, { method: "PATCH", body: uploadForm({}, image) }));
    assert.equal(imageOnly.title, "New title");
    assert.equal(imageOnly.image.public_id, uploaded[0].id);
    assert.deepEqual(removed, [oldImage.public_id]);
    const both = assertSuccess(await request(path, { method: "PATCH", body: uploadForm({ title: "Another title" }, image) }));
    assert.equal(both.title, "Another title");
    assert.equal(both.image.public_id, uploaded[1].id);
    assert.deepEqual(removed, [oldImage.public_id, uploaded[0].id]);
  });

  test("rejects empty updates, unknown fields, invalid IDs and absent banners", async t => {
    const { uploaded } = mockImages(t);
    const seeded = await seed("Summer");
    for (const [id, body, status] of [
      [seeded.id, uploadForm(), 400],
      [seeded.id, { isVisible: false }, 400],
      [seeded.id, { image: oldImage }, 400],
      ["invalid", { title: "New title" }, 400],
      [missingId, uploadForm({}, image), 404],
    ]) {
      assertError(await request(`/admin/banners/${id}`, { method: "PATCH", body }), status);
    }
    assert.deepEqual(uploaded, []);
  });

  test("upload and database update failures preserve the existing title and image", async t => {
    const { uploaded, removed } = mockImages(t);
    const seeded = await seed("Original");
    const path = `/admin/banners/${seeded.id}`;
    const patch = () => request(path, { method: "PATCH", body: uploadForm({ title: "Changed" }, image) });

    const originalUpload = cloudinary.uploader.upload;
    const failingUpload = t.mock.method(cloudinary.uploader, "upload", async () => { throw providerFailure; });
    assertError(await patch(), 503);
    failingUpload.mock.restore();
    assert.equal(cloudinary.uploader.upload, originalUpload);
    assert.deepEqual(removed, []);

    t.mock.method(Banner.collection, "updateOne", async () => { throw new Error("private-db-details"); });
    assertError(await patch(), 500);
    assert.deepEqual(removed, [uploaded[0].id]);
    const persisted = await Banner.findById(seeded.id);
    assert.equal(persisted.title, "Original");
    assert.equal(persisted.image.public_id, oldImage.public_id);
  });

  test("concurrent replacement requests retain the winner's image and remove the losing upload", { timeout: 5000 }, async t => {
    const { uploaded, removed } = mockImages(t);
    const upload = cloudinary.uploader.upload;
    let release;
    const synchronized = new Promise(resolve => { release = resolve; });
    t.mock.method(cloudinary.uploader, "upload", async (...args) => {
      const asset = await upload(...args);
      if (uploaded.length === 2) release();
      await synchronized;
      return asset;
    });
    const seeded = await seed("Original");
    const path = `/admin/banners/${seeded.id}`;
    const patch = () => request(path, { method: "PATCH", body: uploadForm({}, image) });
    const responses = await Promise.all([patch(), patch()]);
    const winner = assertSuccess(responses.find(response => response.status === 200));
    assertError(responses.find(response => response.status === 409), 409);
    assert.equal((await Banner.findById(seeded.id)).image.public_id, winner.image.public_id);
    assert.deepEqual(new Set(removed), new Set([
      oldImage.public_id, uploaded.find(asset => asset.id !== winner.image.public_id).id,
    ]));
  });

  test("an atomic visibility change wins over a replacement based on an older version", { timeout: 5000 }, async t => {
    const { uploaded, removed } = mockImages(t);
    const upload = cloudinary.uploader.upload;
    let reportUpload;
    let finishUpload;
    const uploadStarted = new Promise(resolve => { reportUpload = resolve; });
    const uploadPaused = new Promise(resolve => { finishUpload = resolve; });
    t.mock.method(cloudinary.uploader, "upload", async (...args) => {
      const asset = await upload(...args);
      reportUpload();
      await uploadPaused;
      return asset;
    });
    const seeded = await seed("Original");
    const path = `/admin/banners/${seeded.id}`;
    const replacement = request(path, { method: "PATCH", body: uploadForm({}, image) });
    try {
      await uploadStarted;
      const visibility = await request(path + "/visible", { method: "PATCH", body: { isVisible: false } });
      assert.equal(assertSuccess(visibility).isVisible, false);
    } finally {
      finishUpload();
    }
    assertError(await replacement, 409);
    const persisted = await Banner.findById(seeded.id);
    assert.equal(persisted.isVisible, false);
    assert.equal(persisted.image.public_id, oldImage.public_id);
    assert.deepEqual(removed, [uploaded[0].id]);
  });

  test("sets visibility atomically, including repeated hide and show requests", async () => {
    const seeded = await seed("Visibility");
    const path = `/admin/banners/${seeded.id}/visible`;
    const set = isVisible => request(path, { method: "PATCH", body: { isVisible } });
    const results = await Promise.all([set(false), set(false)]);
    for (const response of results) assert.equal(assertSuccess(response).isVisible, false);
    assert.equal((await Banner.findById(seeded.id)).__v, seeded.__v + 2);
    assert.equal(assertSuccess(await set(true)).isVisible, true);
    assert.equal(assertSuccess(await set(true)).isVisible, true);
    assert.equal((await Banner.findById(seeded.id)).isVisible, true);
  });

  test("rejects bad visibility payloads and IDs and handles database failure", async t => {
    const seeded = await seed("Visibility");
    const patch = (id, body) => request(`/admin/banners/${id}/visible`, { method: "PATCH", body });
    for (const payload of [{ isVisible: "yes" }, { isVisible: 0 }, {}, { isVisible: true, title: "Other" }]) {
      assertError(await patch(seeded.id, payload), 400);
    }
    assertError(await patch("invalid", { isVisible: false }), 400);
    assertError(await patch(missingId, { isVisible: false }), 404);
    t.mock.method(Banner.collection, "findOneAndUpdate", async () => { throw new Error("private-db-details"); });
    assertError(await patch(seeded.id, { isVisible: false }), 500);
    assert.equal((await Banner.findById(seeded.id)).isVisible, true);
  });

  test("admin list returns both visibility states, literal search, pagination and empty results", async () => {
    assert.deepEqual(assertSuccess(await request("/admin/banners")), {
      banners: [], totalBanners: 0, totalPages: 0, page: 1, limit: 8,
    });
    await seed("Sale [2025]", true, new Date("2025-01-01"));
    await seed("Sale 2026", false, new Date("2026-01-01"));
    const all = assertSuccess(await request("/admin/banners"));
    assert.deepEqual(all.banners.map(banner => banner.isVisible), [false, true]);
    const page = assertSuccess(await request("/admin/banners?search=sale&page=2&limit=1"));
    assert.equal(page.totalBanners, 2);
    assert.equal(page.totalPages, 2);
    assert.equal(page.banners[0].title, "Sale [2025]");
    for (const [filter, expected] of [["visible", "Sale [2025]"], ["notvisible", "Sale 2026"]]) {
      const filtered = assertSuccess(await request(`/admin/banners?filter=${filter}`));
      assert.deepEqual(filtered.banners.map(banner => banner.title), [expected]);
      assert.equal(filtered.banners[0].image.url, oldImage.url);
    }
    const literal = assertSuccess(await request("/admin/banners?search=%5B"));
    assert.deepEqual(literal.banners.map(banner => banner.title), ["Sale [2025]"]);
    for (const query of ["page=0", "limit=51", "filter=bad", "unknown=value", "page=1&page=2"]) {
      assertError(await request("/admin/banners?" + query), 400);
    }
  });

  test("public list works for guests and users and projects visible banners in stable order", async () => {
    assert.deepEqual(assertSuccess(await request("/users/banners", { cookie: "" })), []);
    await seed("Old", true, new Date("2025-01-01"));
    await seed("Hidden", false, new Date("2026-01-01"));
    const tiedDate = new Date("2027-01-01");
    await seed("New", true, tiedDate);
    await seed("Newest", true, tiedDate);
    for (const cookie of ["", userCookie]) {
      const response = await request("/users/banners", { cookie });
      const banners = assertSuccess(response);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.deepEqual(banners.map(banner => banner.title), ["Newest", "New", "Old"]);
      for (const banner of banners) {
        assert.deepEqual(Object.keys(banner).sort(), ["_id", "image", "title"]);
        assert.deepEqual(banner.image, { url: oldImage.url });
      }
    }
  });

  test("admin and public list database failures return a safe 500", async t => {
    t.mock.method(Banner.collection, "find", () => { throw new Error("private-db-details"); });
    assertError(await request("/users/banners", { cookie: "" }), 500);
    assertError(await request("/admin/banners"), 500);
  });
});
