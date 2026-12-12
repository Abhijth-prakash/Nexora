const Banner = require("../models/Banner");
const { uploadFile, destroyFile } = require("../config/cloudinary");
const { ValidationError, NotFoundError, ConflictError } = require("../utils/errors");
const logger = require("../utils/logger");

async function uploadImage(file) {
  const uploaded = await uploadFile(file.path);
  return { url: uploaded.secure_url, public_id: uploaded.public_id };
}

async function cleanupImage(publicId) {
  if (!publicId) return;
  try {
    const result = await destroyFile(publicId);
    if (!["ok", "not found"].includes(result.result)) {
      logger.warn("Banner image cleanup returned unexpected result", { publicId });
    }
  } catch {
    logger.warn("Failed to clean up banner image", { publicId });
  }
}

class BannerService {
  static async addBanner(data, file) {
    if (!file) throw new ValidationError("Banner image is required");
    const image = await uploadImage(file);
    try {
      return await Banner.create({ ...data, image });
    } catch (error) {
      await cleanupImage(image.public_id);
      throw error;
    }
  }

  static async updateBanner(id, data, file) {
    if (!file && Object.keys(data).length === 0) {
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
      if (image) await cleanupImage(image.public_id);
      if (error.name === "VersionError") {
        throw new ConflictError("Banner changed; please retry");
      }
      throw error;
    }

    if (image && oldPublicId !== image.public_id) {
      await cleanupImage(oldPublicId);
    }
    return banner;
  }

  static async visibleToggle(id, isVisible) {
    const banner = await Banner.findByIdAndUpdate(
      id,
      { $set: { isVisible }, $inc: { __v: 1 } },
      { returnDocument: "after", runValidators: true }
    );
    if (!banner) throw new NotFoundError("Banner not found");
    return banner;
  }

  static async getBanners() {
    return Banner.find({ isVisible: true })
      .select("title image.url")
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  }
}

module.exports = BannerService;
