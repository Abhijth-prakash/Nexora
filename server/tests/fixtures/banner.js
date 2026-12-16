const { access } = require("node:fs/promises");
const cloudinary = require("cloudinary").v2;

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

function mockImages() {
  const uploaded = [];
  const removed = [];
  jest.spyOn(cloudinary.uploader, "upload").mockImplementation(async (path, options) => {
    await access(path);
    expect(options.overwrite).toBe(false);
    expect(options.resource_type).toBe("image");
    uploaded.push({ path, id: options.public_id });
    return { secure_url: `https://test.invalid/${options.public_id}.png`, public_id: options.public_id };
  });
  jest.spyOn(cloudinary.uploader, "destroy").mockImplementation(async id => {
    removed.push(id);
    return { result: "ok" };
  });
  return { uploaded, removed };
}

module.exports = { png, uploadForm, image, oldImage, providerFailure, mockImages };
