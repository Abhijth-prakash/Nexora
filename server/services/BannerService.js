const Banner = require("../models/Banner");
const { uploadFile, destroyFile } = require("../config/cloudinary");
const { ValidationError, NotFoundError, ConflictError, ErrorUtils } = require("../utils/errors");
const logger = require("../utils/logger");

async function uploadImage(file) {
  const uploaded = await uploadFile(file.path);
  return { url: uploaded.secure_url, public_id: uploaded.public_id };
}

async function cleanupImage(publicId, reason) {
  if (!publicId) return;
  try {
    const result = await destroyFile(publicId);
    if (!["ok", "not found"].includes(result?.result)) {
      logger.warn("Banner image cleanup returned unexpected result", { publicId, reason });
    }
  } catch (error) {
    logger.error("Banner image cleanup failed", {
      publicId, reason, code: ErrorUtils.normalize(error).code,
    });
  }
}

// A network/write-concern failure can occur after MongoDB commits a write.
// Retain the asset on ambiguous failures rather than break a saved banner.
async function cleanupFailedWrite(image, error) {
  if (!image) return;
  if (["ValidationError", "VersionError", "DocumentNotFoundError"].includes(error.name) ||
      error.code === 11000) {
    await cleanupImage(image.public_id, "rejected-write");
  } else {
    logger.warn("Banner image retained after uncertain database write", {
      publicId: image.public_id, code: ErrorUtils.normalize(error).code,
    });
  }
}

class BannerService {
  static async addBanner(data, file) {
    if (!file) throw new ValidationError("Banner image is required", [
      { field: "image", message: "Banner image is required" },
    ]);
    const image = await uploadImage(file);
    let banner;
    try {
      banner = await Banner.create({ title: data.title, isVisible: data.isVisible, image });
    } catch (error) {
      await cleanupFailedWrite(image, error);
      throw error;
    }
    logger.info("Banner added successfully", { bannerId: String(banner._id) });
    return banner;
  }

  static async updateBanner(id, data, file) {
    if (!file && data.title === undefined) {
      throw new ValidationError("Provide a title or image to update");
    }
    const banner = await Banner.findById(id);
    if (!banner) throw new NotFoundError("Banner not found");

    const oldPublicId = banner.image.public_id;
    const image = file ? await uploadImage(file) : null;
    try {
      if (data.title !== undefined) banner.title = data.title;
      if (image) banner.image = image;
      await banner.save();
    } catch (error) {
      await cleanupFailedWrite(image, error);
      if (["VersionError", "DocumentNotFoundError"].includes(error.name)) {
        throw new ConflictError("Banner changed; please retry");
      }
      throw error;
    }

    if (image && oldPublicId !== image.public_id) {
      await cleanupImage(oldPublicId, "image-replaced");
    }
    logger.info("Banner updated successfully", { bannerId: id, imageReplaced: Boolean(image) });
    return banner;
  }

  static async visibleToggle(id, isVisible) {
    const banner = await Banner.findByIdAndUpdate(
      id,
      { $set: { isVisible }, $inc: { __v: 1 } },
      { returnDocument: "after", runValidators: true }
    );
    if (!banner) throw new NotFoundError("Banner not found");
    logger.info("Banner visibility updated successfully", { bannerId: id, isVisible });
    return banner;
  }

  static async getBanners() {
    // Request failures are logged once by the global error handler.
    return Banner.find({ isVisible: true })
      .select("title image.url")
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  }
}

module.exports = BannerService;
