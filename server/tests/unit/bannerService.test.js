const mongoose = require("mongoose");
const cloudinary = require("cloudinary").v2;
const Banner = require("../../models/Banner");
const BannerService = require("../../services/BannerService");
const { oldImage, providerFailure, mockImages } = require("../fixtures/banner");

const missingId = "000000000000000000000002";

test("banner schema requires a title and both image fields", async () => {
  const banner = new Banner({ title: " x ", image: { url: oldImage.url } });
  await expect(banner.validate()).rejects.toMatchObject({
    errors: { "image.public_id": expect.any(Error), title: expect.any(Error) },
  });
});

test("creation failure cleans up the uploaded image and propagates the error", async () => {
  const { uploaded, removed } = mockImages();
  const query = {
    collation: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(null),
  };
  const lookup = jest.spyOn(Banner, "findOne").mockReturnValue(query);
  const failure = new Error("database write failed");
  jest.spyOn(Banner.prototype, "save").mockRejectedValue(failure);
  await expect(BannerService.addBanner({ title: "Summer" }, { path: __filename })).rejects.toBe(failure);
  expect(lookup).toHaveBeenCalledWith({ title: "Summer" });
  expect(removed).toEqual([uploaded[0].id]);
});

test("a write with an unknown outcome retains the replacement and original images", async () => {
  const { uploaded, removed } = mockImages();
  const error = new mongoose.mongo.MongoNetworkError("lost connection during write");
  jest.spyOn(Banner, "findById").mockImplementation(async () => new Banner({ title: "Summer", image: oldImage }));
  jest.spyOn(Banner.prototype, "save").mockImplementation(async () => { throw error; });

  await expect(BannerService.updateBanner(missingId, {}, { path: __filename })).rejects.toBe(error);
  expect(uploaded.length).toBe(1);
  expect(removed).toEqual([]);
});

test("post-write Cloudinary cleanup failure preserves the successful update", async () => {
  mockImages();
  jest.spyOn(cloudinary.uploader, "destroy").mockImplementation(async () => { throw providerFailure; });
  const banner = new Banner({ title: "Summer", image: oldImage });
  jest.spyOn(Banner, "findById").mockImplementation(async () => banner);
  jest.spyOn(banner, "save").mockImplementation(async () => banner);

  const updated = await BannerService.updateBanner(banner.id, {}, { path: __filename });
  expect(updated.image.public_id).not.toBe(oldImage.public_id);
});

