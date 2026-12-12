const { randomUUID } = require("node:crypto");
const Banner = require("../models/Banner");
const { uploadFile, destroyFile } = require("../config/cloudinary");
const { ValidationError, NotFoundError, ConflictError } = require("../utils/errors");
const escapeRegex = require("../utils/escapeRegex");
const logger = require("../utils/logger");

async function uploadImage(file) {
  const uploaded = await uploadFile(file.path, {
    resource_type: "image",
    public_id: `banner-${randomUUID()}`,
    overwrite: false,
  });
  return { url: uploaded.secure_url, public_id: uploaded.public_id };
}

async function cleanupImage(publicId, bannerId, reason) {
  if (!publicId) return;
  try {
    const result = await destroyFile(publicId);
    if (["ok", "not found"].includes(result?.result)) return;
    logger.warn("Cloudinary did not confirm banner image deletion", { bannerId, reason });
  } catch (error) {
    const status = error.cause?.http_code;
    logger.warn("Cloudinary banner image deletion failed", {
      bannerId, reason, providerStatus: Number.isInteger(status) ? status : undefined,
    });
  }
}

async function cleanupFailedWrite(image, bannerId, error) {
  if (!image) return;
  // These failures can occur after MongoDB applies the write.
  if (["MongoNetworkError", "MongoNetworkTimeoutError", "MongoOperationTimeoutError",
    "MongoWriteConcernError"].includes(error.name) || error.writeConcernError) {
    logger.warn("Retained banner image after unconfirmed database write", { bannerId });
    return;
  }
  await cleanupImage(image.public_id, bannerId, "database write failed");
}

class BannerService {
  static async addBanner({ title, isVisible }, file) {
    if (!file) throw new ValidationError("Banner image is required");

    const banner = new Banner({ title, isVisible, image: await uploadImage(file) });
    try {
      await banner.save();
    } catch (error) {
      await cleanupFailedWrite(banner.image, banner.id, error);
      throw error;
    }
    logger.info("Banner created", { bannerId: banner.id });
    return banner;
  }

  static async updateBanner(id, { title }, file) {
    if (!file && title === undefined) {
      throw new ValidationError("Provide a title or image to update");
    }
    const banner = await Banner.findById(id);
    if (!banner) throw new NotFoundError("Banner not found");

    const oldPublicId = banner.image.public_id;
    const image = file ? await uploadImage(file) : null;
    if (title !== undefined) banner.title = title;
    if (image) banner.image = image;

    try {
      await banner.save();
    } catch (error) {
      await cleanupFailedWrite(image, id, error);
      if (error.name === "VersionError") {
        throw new ConflictError("Banner changed; please retry");
      }
      throw error;
    }

    if (image && oldPublicId !== image.public_id) {
      await cleanupImage(oldPublicId, id, "image replaced");
    }
    logger.info("Banner updated", { bannerId: id, imageReplaced: Boolean(image) });
    return banner;
  }

  static async visibleToggle(id, isVisible) {
    const banner = await Banner.findByIdAndUpdate(
      id,
      { $set: { isVisible }, $inc: { __v: 1 } },
      { returnDocument: "after", runValidators: true }
    );
    if (!banner) throw new NotFoundError("Banner not found");
    logger.info("Banner visibility updated", { bannerId: id, isVisible });
    return banner;
  }

  static async listBanners({ page, limit, search, filter }) {
    const query = {};
    if (filter) query.isVisible = filter === "visible";
    if (search) query.title = { $regex: escapeRegex(search), $options: "i" };

    const [banners, totalBanners] = await Promise.all([
      Banner.find(query)
        .select("title image.url isVisible createdAt updatedAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Banner.countDocuments(query),
    ]);
    return { banners, totalBanners, totalPages: Math.ceil(totalBanners / limit), page, limit };
  }

  static async getBanners() {
    return Banner.find({ isVisible: true })
      .select("title image.url")
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  }
}

module.exports = BannerService;
