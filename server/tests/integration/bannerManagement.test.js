const { once } = require("node:events");
const { access } = require("node:fs/promises");
const cookieParser = require("cookie-parser");
const express = require("express");
const cloudinary = require("cloudinary").v2;
const config = require("../../config/config");

config.JWT.ADMIN_SECRET = "banner-integration-admin-test-only";
config.JWT.USER_SECRET = "banner-integration-user-test-only";

const { generateAdminToken, generateUserToken } = require("../../utils/jwt");
const { errorHandler, notFound } = require("../../middilewares/errorHandler");
const Banner = require("../../models/Banner");
const Admin = require("../../models/Admin");
const adminRouter = require("../../routes/admin/Banners");
const publicRouter = require("../../routes/user/BannerRoutes");

const missingId = "000000000000000000000002";
const { png, uploadForm, image, oldImage, providerFailure, mockImages } = require("../fixtures/banner");
const { mongoFixture } = require("../setup/mongo");

describe("banner HTTP integration with isolated MongoDB", () => {
  mongoFixture();
  let server;
  let baseUrl;
  let adminCookie;
  let userCookie;

  beforeAll(async () => {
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

  afterAll(async () => {
    if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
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
    expect(response.status).toBe(status);
    expect(response.body.success).toBe(true);
    return response.body.data;
  }

  function assertError(response, status) {
    expect(response.status).toBe(status);
    expect(response.body.success).toBe(false);
    expect(response.body.error.statusCode).toBe(status);
    expect(JSON.stringify(response.body)).not.toMatch(/private-provider-details|private-db-details/);
  }

  test("deletion removes only the stored banner image once and refreshes the public list", async () => {
    const { removed } = mockImages();
    const banner = await seed("Winter");
    const path = "/admin/banners/" + banner.id;
    assertError(await request("/admin/banners/bad", { method: "DELETE" }), 400);
    assertError(await request(path, { method: "DELETE", cookie: userCookie }), 401);
    expect(removed).toEqual([]);
    expect(assertSuccess(await request("/users/banners", { cookie: "" }))).toHaveLength(1);
    expect(assertSuccess(await request(path, { method: "DELETE" }))).toEqual({ cleanupPending: false });
    assertError(await request(path, { method: "DELETE" }), 404);
    expect(removed).toEqual([oldImage.public_id]);
    expect(assertSuccess(await request("/users/banners", { cookie: "" }))).toEqual([]);
  });

  test("deletion preserves a shared image and reports provider cleanup failure", async () => {
    const { removed } = mockImages();
    const first = await seed("First");
    const second = await seed("Second");
    assertSuccess(await request("/admin/banners/" + first.id, { method: "DELETE" }));
    expect(removed).toEqual([]);
    require("cloudinary").v2.uploader.destroy.mockRejectedValueOnce(providerFailure);
    expect(assertSuccess(await request("/admin/banners/" + second.id, { method: "DELETE" })))
      .toEqual({ cleanupPending: true });
    expect(await Banner.exists({ _id: second.id })).toBeNull();
  });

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

  test("creation persists a validated multipart title, image and visibility and removes the temporary file", async () => {
    const { uploaded, removed } = mockImages();
    const data = assertSuccess(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: "  Summer  ", isVisible: "false" }, image),
    }), 201);
    const persisted = await Banner.findById(data._id);
    expect(persisted.title).toBe("Summer");
    expect(persisted.isVisible).toBe(false);
    expect(persisted.image.public_id).toBe(uploaded[0].id);
    expect(removed).toEqual([]);

    await expect(access(uploaded[0].path)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("invalid, malformed and oversized creation requests never reach Cloudinary", async () => {
    const { uploaded } = mockImages();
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
    expect(uploaded).toEqual([]);
  });

  test("rejects a duplicate title before uploading an image", async () => {
    await seed("Summer");
    const { uploaded } = mockImages();
    assertError(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: " summer " }, image),
    }), 409);
    expect(uploaded).toHaveLength(0);
    expect(await Banner.countDocuments()).toBe(1);
  });

  test("creation upload failure returns 503 and leaves the database unchanged", async () => {
    jest.spyOn(cloudinary.uploader, "upload").mockImplementation(async () => { throw providerFailure; });
    assertError(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: "Summer" }, image),
    }), 503);
    expect(await Banner.countDocuments()).toBe(0);
  });

  test("creation database failure returns 500 and removes the unreferenced upload", async () => {
    const { uploaded, removed } = mockImages();
    jest.spyOn(Banner.collection, "insertOne").mockImplementation(async () => { throw new Error("private-db-details"); });
    assertError(await request("/admin/banners", {
      method: "POST", body: uploadForm({ title: "Summer" }, image),
    }), 500);
    expect(await Banner.countDocuments()).toBe(0);
    expect(removed).toEqual([uploaded[0].id]);
  });

  test("supports title-only, image-only and combined updates in sequence", async () => {
    const { uploaded, removed } = mockImages();
    const seeded = await seed("Original");
    const path = `/admin/banners/${seeded.id}`;
    const titleOnly = assertSuccess(await request(path, { method: "PATCH", body: { title: "New title" } }));
    expect(titleOnly.title).toBe("New title");
    expect(titleOnly.image.public_id).toBe(oldImage.public_id);
    expect(removed).toEqual([]);
    const imageOnly = assertSuccess(await request(path, { method: "PATCH", body: uploadForm({}, image) }));
    expect(imageOnly.title).toBe("New title");
    expect(imageOnly.image.public_id).toBe(uploaded[0].id);
    expect(removed).toEqual([oldImage.public_id]);
    const both = assertSuccess(await request(path, { method: "PATCH", body: uploadForm({ title: "Another title" }, image) }));
    expect(both.title).toBe("Another title");
    expect(both.image.public_id).toBe(uploaded[1].id);
    expect(removed).toEqual([oldImage.public_id, uploaded[0].id]);
  });

  test("rejects empty updates, unknown fields, invalid IDs and absent banners", async () => {
    const { uploaded } = mockImages();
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
    expect(uploaded).toEqual([]);
  });

  test("upload and database update failures preserve the existing title and image", async () => {
    const { uploaded, removed } = mockImages();
    const seeded = await seed("Original");
    const path = `/admin/banners/${seeded.id}`;
    const patch = () => request(path, { method: "PATCH", body: uploadForm({ title: "Changed" }, image) });

    cloudinary.uploader.upload.mockRejectedValueOnce(providerFailure);
    assertError(await patch(), 503);
    expect(removed).toEqual([]);

    jest.spyOn(Banner.collection, "updateOne").mockImplementation(async () => { throw new Error("private-db-details"); });
    assertError(await patch(), 500);
    expect(removed).toEqual([uploaded[0].id]);
    const persisted = await Banner.findById(seeded.id);
    expect(persisted.title).toBe("Original");
    expect(persisted.image.public_id).toBe(oldImage.public_id);
  });

  test("concurrent replacement requests retain the winner's image and remove the losing upload", async () => {
    const { uploaded, removed } = mockImages();
    const upload = cloudinary.uploader.upload.getMockImplementation();
    let release;
    const synchronized = new Promise(resolve => { release = resolve; });
    jest.spyOn(cloudinary.uploader, "upload").mockImplementation(async (...args) => {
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
    expect((await Banner.findById(seeded.id)).image.public_id).toBe(winner.image.public_id);
    expect(new Set(removed)).toEqual(new Set([
      oldImage.public_id, uploaded.find(asset => asset.id !== winner.image.public_id).id,
    ]));
  }, 5000);

  test("an atomic visibility change wins over a replacement based on an older version", async () => {
    const { uploaded, removed } = mockImages();
    const upload = cloudinary.uploader.upload.getMockImplementation();
    let reportUpload;
    let finishUpload;
    const uploadStarted = new Promise(resolve => { reportUpload = resolve; });
    const uploadPaused = new Promise(resolve => { finishUpload = resolve; });
    jest.spyOn(cloudinary.uploader, "upload").mockImplementation(async (...args) => {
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
      expect(assertSuccess(visibility).isVisible).toBe(false);
    } finally {
      finishUpload();
    }
    assertError(await replacement, 409);
    const persisted = await Banner.findById(seeded.id);
    expect(persisted.isVisible).toBe(false);
    expect(persisted.image.public_id).toBe(oldImage.public_id);
    expect(removed).toEqual([uploaded[0].id]);
  }, 5000);

  test("sets visibility atomically, including repeated hide and show requests", async () => {
    const seeded = await seed("Visibility");
    const path = `/admin/banners/${seeded.id}/visible`;
    const set = isVisible => request(path, { method: "PATCH", body: { isVisible } });
    const results = await Promise.all([set(false), set(false)]);
    for (const response of results) expect(assertSuccess(response).isVisible).toBe(false);
    expect((await Banner.findById(seeded.id)).__v).toBe(seeded.__v + 2);
    expect(assertSuccess(await set(true)).isVisible).toBe(true);
    expect(assertSuccess(await set(true)).isVisible).toBe(true);
    expect((await Banner.findById(seeded.id)).isVisible).toBe(true);
  });

  test("rejects bad visibility payloads and IDs and handles database failure", async () => {
    const seeded = await seed("Visibility");
    const patch = (id, body) => request(`/admin/banners/${id}/visible`, { method: "PATCH", body });
    for (const payload of [{ isVisible: "yes" }, { isVisible: 0 }, {}, { isVisible: true, title: "Other" }]) {
      assertError(await patch(seeded.id, payload), 400);
    }
    assertError(await patch("invalid", { isVisible: false }), 400);
    assertError(await patch(missingId, { isVisible: false }), 404);
    jest.spyOn(Banner.collection, "findOneAndUpdate").mockImplementation(async () => { throw new Error("private-db-details"); });
    assertError(await patch(seeded.id, { isVisible: false }), 500);
    expect((await Banner.findById(seeded.id)).isVisible).toBe(true);
  });

  test("admin list returns both visibility states, literal search, pagination and empty results", async () => {
    expect(assertSuccess(await request("/admin/banners"))).toEqual({
      banners: [], totalBanners: 0, totalPages: 0, page: 1, limit: 8,
    });
    await seed("Sale [2025]", true, new Date("2025-01-01"));
    await seed("Sale 2026", false, new Date("2026-01-01"));
    const all = assertSuccess(await request("/admin/banners"));
    expect(all.banners.map(banner => banner.isVisible)).toEqual([false, true]);
    const page = assertSuccess(await request("/admin/banners?search=sale&page=2&limit=1"));
    expect(page.totalBanners).toBe(2);
    expect(page.totalPages).toBe(2);
    expect(page.banners[0].title).toBe("Sale [2025]");
    for (const [filter, expected] of [["visible", "Sale [2025]"], ["notvisible", "Sale 2026"]]) {
      const filtered = assertSuccess(await request(`/admin/banners?filter=${filter}`));
      expect(filtered.banners.map(banner => banner.title)).toEqual([expected]);
      expect(filtered.banners[0].image.url).toBe(oldImage.url);
    }
    const literal = assertSuccess(await request("/admin/banners?search=%5B"));
    expect(literal.banners.map(banner => banner.title)).toEqual(["Sale [2025]"]);
    for (const query of ["page=0", "limit=51", "filter=bad", "unknown=value", "page=1&page=2"]) {
      assertError(await request("/admin/banners?" + query), 400);
    }
  });

  test("public list works for guests and users and projects visible banners in stable order", async () => {
    expect(assertSuccess(await request("/users/banners", { cookie: "" }))).toEqual([]);
    await seed("Old", true, new Date("2025-01-01"));
    await seed("Hidden", false, new Date("2026-01-01"));
    const tiedDate = new Date("2027-01-01");
    await seed("New", true, tiedDate);
    await seed("Newest", true, tiedDate);
    for (const cookie of ["", userCookie]) {
      const response = await request("/users/banners", { cookie });
      const banners = assertSuccess(response);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(banners.map(banner => banner.title)).toEqual(["Newest", "New", "Old"]);
      for (const banner of banners) {
        expect(Object.keys(banner).sort()).toEqual(["_id", "image", "title"]);
        expect(banner.image).toEqual({ url: oldImage.url });
      }
    }
  });

  test("admin and public list database failures return a safe 500", async () => {
    jest.spyOn(Banner.collection, "find").mockImplementation(() => { throw new Error("private-db-details"); });
    assertError(await request("/users/banners", { cookie: "" }), 500);
    assertError(await request("/admin/banners"), 500);
  });
});
