const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const errors = require("../utils/errors");

// Execute the actual service with isolated dependencies; no credentials required.
function fixture() {
  const calls = [];
  const logs = [];
  const old = { url: "https://example.com/old", public_id: "old" };
  const banner = { _id: "id", title: "Old", image: old, async save() { calls.push("save"); } };
  const model = {
    async create(data) { calls.push("create"); return { _id: "id", ...data }; },
    async findById() { return banner; },
    async findByIdAndUpdate(id, update, options) {
      calls.push({ id, update, options }); return { ...banner, isVisible: update.$set.isVisible };
    },
    find(filter) {
      calls.push(filter);
      return { select(value) { calls.push(value); return this; },
        sort(value) { calls.push(value); return this; },
        async lean() { return []; } };
    },
  };
  const cloud = {
    async uploadFile() { calls.push("upload"); return { secure_url: "https://example.com/new", public_id: "new" }; },
    async destroyFile(id) { calls.push("destroy:" + id); return { result: "ok" }; },
  };
  const logger = Object.fromEntries(["info", "warn", "error"].map(level =>
    [level, (...args) => logs.push([level, ...args])]));
  const dependencies = { "../models/Banner": model, "../config/cloudinary": { uploadFile: (...args) => cloud.uploadFile(...args), destroyFile: (...args) => cloud.destroyFile(...args) },
    "../utils/errors": errors, "../utils/logger": logger };
  const module = { exports: {} };
  const source = readFileSync(join(__dirname, "../services/BannerService.js"), "utf8");
  vm.runInThisContext("(function(require,module){" + source + "\n})")(name => {
    if (!(name in dependencies)) throw new Error("Unexpected dependency: " + name);
    return dependencies[name];
  }, module);
  return { service: module.exports, model, cloud, banner, calls, logs };
}
const file = { path: "/test/image" };
const data = { title: "Sale", isVisible: true };

test("create uploads then stores trusted metadata", async () => {
  const f = fixture(); const b = await f.service.addBanner(data, file);
  assert.deepEqual(f.calls, ["upload", "create"]);
  assert.equal(b.image.public_id, "new"); assert.equal(f.logs[0][0], "info");
});
test("missing file rejects before upload", async () => {
  const f = fixture(); await assert.rejects(f.service.addBanner(data), { statusCode: 400 });
  assert.deepEqual(f.calls, []);
});
test("provider error propagates without database insert", async () => {
  const f = fixture(); f.cloud.uploadFile = async () => { throw new errors.ServiceUnavailableError(); };
  await assert.rejects(f.service.addBanner(data, file), { statusCode: 503 }); assert.deepEqual(f.calls, []);
});
test("definitive create rejection cleans new image", async () => {
  const f = fixture(); f.model.create = async () => { throw new errors.ValidationError("bad"); };
  await assert.rejects(f.service.addBanner(data, file), { statusCode: 400 });
  assert.deepEqual(f.calls, ["upload", "destroy:new"]);
});
test("ambiguous create failure retains image", async () => {
  const f = fixture(); f.model.create = async () => { throw new Error("network"); };
  await assert.rejects(f.service.addBanner(data, file), /network/);
  assert.deepEqual(f.calls, ["upload"]); assert.equal(f.logs[0][0], "warn");
});
test("title-only update avoids Cloudinary", async () => {
  const f = fixture(); const b = await f.service.updateBanner("id", { title: "New" });
  assert.equal(b.title, "New"); assert.deepEqual(f.calls, ["save"]);
});
test("replacement saves before deleting old asset", async () => {
  const f = fixture(); await f.service.updateBanner("id", {}, file);
  assert.deepEqual(f.calls, ["upload", "save", "destroy:old"]);
});
test("version conflict cleans new image and returns 409", async () => {
  const f = fixture(); f.banner.save = async () => { throw Object.assign(new Error(), { name: "VersionError" }); };
  await assert.rejects(f.service.updateBanner("id", {}, file), { statusCode: 409 });
  assert.deepEqual(f.calls, ["upload", "destroy:new"]);
});
test("uncertain replacement retains both assets", async () => {
  const f = fixture(); f.banner.save = async () => { throw new Error("network"); };
  await assert.rejects(f.service.updateBanner("id", {}, file), /network/);
  assert.deepEqual(f.calls, ["upload"]); assert.equal(f.logs[0][0], "warn");
});
test("failed old-image cleanup logs sanitized error and preserves successful update", async () => {
  const f = fixture(); f.cloud.destroyFile = async () => { throw new Error("secret"); };
  const b = await f.service.updateBanner("id", {}, file);
  assert.equal(b.image.public_id, "new"); assert.equal(f.logs[0][0], "error");
  assert.ok(!JSON.stringify(f.logs).includes("secret"));
});
test("empty and missing-banner updates reject without upload", async () => {
  const f = fixture(); await assert.rejects(f.service.updateBanner("id", {}), { statusCode: 400 });
  f.model.findById = async () => null;
  await assert.rejects(f.service.updateBanner("id", {}, file), { statusCode: 404 });
  assert.deepEqual(f.calls, []);
});
test("visibility uses explicit state, increments version and does not delete", async () => {
  const f = fixture(); for (const state of [false, true]) {
    assert.equal((await f.service.visibleToggle("id", state)).isVisible, state);
  }
  assert.deepEqual(f.calls[0].update, { $set: { isVisible: false }, $inc: { __v: 1 } });
  assert.equal(f.calls.length, 2);
});
test("missing visibility target returns 404", async () => {
  const f = fixture(); f.model.findByIdAndUpdate = async () => null;
  await assert.rejects(f.service.visibleToggle("id", false), { statusCode: 404 });
});
test("public query filters and projects only intended fields", async () => {
  const f = fixture(); assert.deepEqual(await f.service.getBanners(), []);
  assert.deepEqual(f.calls, [{ isVisible: true }, "title image.url", { createdAt: -1, _id: -1 }]);
});
