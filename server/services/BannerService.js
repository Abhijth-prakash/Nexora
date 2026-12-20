
const { randomUUID } = require("node:crypto");
const Banner = require("../models/Banner");
const { uploadFile, destroyFile } = require("../config/cloudinary");
const {
    ConflictError,
    NotFoundError,
    ValidationError,
} = require("../utils/errors");
const escapeRegex = require("../utils/escapeRegex");
const logger = require("../utils/logger");

const titleCollation = {
    locale: "en",
    strength: 2,
};

// Upload banner image
const uploadImage = async (file) => {
    const startTime = Date.now();

    const result = await uploadFile(file.path, {
        resource_type: "image",
        public_id: `banner-${randomUUID()}`,
        overwrite: false,
        timeout: 30000,
    });

    logger.info("Banner image uploaded successfully", {
        duration: Date.now() - startTime,
    });

    return {
        url: result.secure_url,
        public_id: result.public_id,
    };
};

// Delete banner image
const deleteImage = async (publicId) => {
    if (!publicId) return;

    try {
        const result = await destroyFile(publicId);

        if (!["ok", "not found"].includes(result?.result)) {
            logger.warn("Banner image deletion not confirmed", { publicId });
            return false;
        }

        logger.info("Banner image cleanup completed");
        return true;

    } catch (error) {
        logger.warn("Failed to delete banner image", {
            publicId,
            error: error.name,
            providerStatus: error.cause?.http_code,
        });
    }
};

// Handle failed database writes
const cleanupFailedUpload = async (image, error) => {
    if (!image) return;

    const uncertainWrite = [
        "MongoNetworkError",
        "MongoNetworkTimeoutError",
        "MongoOperationTimeoutError",
        "MongoWriteConcernError",
    ].includes(error.name) ||
        error.writeConcernError ||
        error.hasErrorLabel?.("RetryableWriteError");

    if (uncertainWrite) {
        logger.warn(
            "Banner image retained due to uncertain database write"
        );
        return;
    }

    await deleteImage(image.public_id);
};

// Consistent service-level error logging
const logError = (message, error) => {
    const metadata = {
        error: error.name,
        code: error.code,
        statusCode: error.statusCode,
        providerStatus: error.cause?.http_code,
    };

    if (error.statusCode >= 400 && error.statusCode < 500) {
        logger.warn(message, metadata);
    } else {
        logger.error(message, metadata);
    }
};

class BannerService {

    // Add banner
    static async addBanner(data, file) {
        let uploadedImage = null;

        try {
            const { title, isVisible } = data;
            const normalizedTitle = title?.trim();

            if (!normalizedTitle) {
                throw new ValidationError("Banner title is required");
            }

            if (!file) {
                throw new ValidationError("Banner image is required");
            }

            // Check duplicate before uploading to Cloudinary
            const existingBanner = await Banner.findOne({
                title: normalizedTitle,
            })
                .collation(titleCollation)
                .select("_id")
                .lean();

            if (existingBanner) {
                throw new ConflictError("Banner title already exists");
            }

            // Upload only after validation succeeds
            uploadedImage = await uploadImage(file);

            const newBanner = new Banner({
                title: normalizedTitle,
                image: uploadedImage,
                isVisible,
            });

            await newBanner.save();

            logger.info("New banner added successfully", {
                bannerId: newBanner._id,
            });

            return newBanner;

        } catch (error) {
            await cleanupFailedUpload(uploadedImage, error);

            if (error.code === 11000) {
                error = new ConflictError("Banner title already exists");
            }

            logError("Failed to add banner", error);

            throw error;
        }
    }


    // Update banner
    static async updateBanner(id, data, file) {
        let uploadedImage = null;

        try {
            const { title } = data;
            const normalizedTitle = title?.trim();

            if (!file && title === undefined) {
                throw new ValidationError(
                    "Provide a title or image to update"
                );
            }

            if (title !== undefined && !normalizedTitle) {
                throw new ValidationError(
                    "Banner title cannot be empty"
                );
            }

            const banner = await Banner.findById(id);

            if (!banner) {
                throw new NotFoundError("Banner not found");
            }

            // Check duplicate title, excluding current banner
            if (
                normalizedTitle !== undefined &&
                normalizedTitle !== banner.title
            ) {
                const existingBanner = await Banner.findOne({
                    _id: { $ne: id },
                    title: normalizedTitle,
                })
                    .collation(titleCollation)
                    .select("_id")
                    .lean();

                if (existingBanner) {
                    throw new ConflictError(
                        "Banner title already exists"
                    );
                }

                banner.title = normalizedTitle;
            }

            const oldPublicId = banner.image.public_id;

            // Upload only if a replacement image is provided
            if (file) {
                uploadedImage = await uploadImage(file);

                banner.image = uploadedImage;
            }

            if (!banner.isModified()) {
                throw new ValidationError(
                    "No changes provided"
                );
            }

            // Save the updated banner
            await banner.save();

            // Database write succeeded.
            // The uploaded image now belongs to the banner.
            const imageReplaced = Boolean(uploadedImage);
            uploadedImage = null;

            // Delete old image only after successful update
            if (
                imageReplaced &&
                oldPublicId !== banner.image.public_id
            ) {
                await deleteImage(oldPublicId);
            }

            logger.info("Banner updated successfully", {
                bannerId: id,
                imageReplaced,
            });

            return banner;

        } catch (error) {
            await cleanupFailedUpload(uploadedImage, error);

            if (error.code === 11000) {
                error = new ConflictError(
                    "Banner title already exists"
                );
            }

            if (error.name === "VersionError") {
                error = new ConflictError(
                    "Banner changed. Please try again"
                );
            }

            logError("Failed to update banner", error);

            throw error;
        }
    }


    // Toggle banner visibility
    static async deleteBanner(id) {
        try {
            // Only the winner of a concurrent delete may remove the stored asset.
            const banner = await Banner.findByIdAndDelete(id);
            if (!banner) throw new NotFoundError("Banner not found");
            const publicId = banner.image?.public_id;
            let cleanupPending = false;
            try {
                if (publicId && !await Banner.exists({ "image.public_id": publicId })) {
                    cleanupPending = !await deleteImage(publicId);
                }
            } catch (error) {
                // The banner is already deleted. Retain the asset if ownership is uncertain.
                cleanupPending = true;
                logger.warn("Could not verify banner image references", { publicId, error: error.name });
            }
            logger.info("Banner deleted", { bannerId: id, cleanupPending });
            return { cleanupPending };
        } catch (error) {
            logger.error("Failed to delete banner", { bannerId: id, error: error.name });
            throw error;
        }
    }

    static async visibleToggle(id, isVisible) {
        try {
            if (typeof isVisible !== "boolean") {
                throw new ValidationError(
                    "Invalid visibility value"
                );
            }

            const banner = await Banner.findByIdAndUpdate(
                id,
                {
                    $set: { isVisible },
                    $inc: { __v: 1 },
                },
                {
                    returnDocument: "after",
                    runValidators: true,
                }
            );

            if (!banner) {
                throw new NotFoundError("Banner not found");
            }

            logger.info(
                "Banner visibility updated successfully",
                {
                    bannerId: id,
                    isVisible,
                }
            );

            return banner;

        } catch (error) {
            logError(
                "Failed to toggle banner visibility",
                error
            );

            throw error;
        }
    }


    // Get all banners - Admin
    static async listBanners({
        page = 1,
        limit = 8,
        search = "",
        filter = "",
    }) {
        try {
            const currentPage = Number(page);
            const currentLimit = Number(limit);

            if (
                !Number.isSafeInteger(currentPage) ||
                currentPage < 1 ||
                !Number.isSafeInteger(currentLimit) ||
                currentLimit < 1
            ) {
                throw new ValidationError(
                    "Invalid pagination values"
                );
            }

            const skip = (currentPage - 1) * currentLimit;

            const query = {};

            // Search by title
            if (search) {
                query.title = {
                    $regex: escapeRegex(search.trim()),
                    $options: "i",
                };
            }

            // Visibility filter
            if (filter === "visible") {
                query.isVisible = true;
            } else if (filter === "notvisible") {
                query.isVisible = false;
            }

            // Execute both database queries in parallel
            const [banners, totalBanners] = await Promise.all([
                Banner.find(query)
                    .select(
                        "title image.url isVisible createdAt updatedAt"
                    )
                    .sort({ createdAt: -1, _id: -1 })
                    .skip(skip)
                    .limit(currentLimit)
                    .lean(),

                Banner.countDocuments(query),
            ]);

            const totalPages = Math.ceil(
                totalBanners / currentLimit
            );

            logger.info("Fetched banners successfully");

            return {
                banners,
                totalBanners,
                totalPages,
                page: currentPage,
                limit: currentLimit,
            };

        } catch (error) {
            logError("Failed to fetch banners", error);

            throw error;
        }
    }


    // Get visible banners - Customer homepage
    static async getBanners() {
        try {
            const banners = await Banner.find({
                isVisible: true,
            })
                .select("title image.url")
                .sort({ createdAt: -1, _id: -1 })
                .lean();

            logger.info("Fetched visible banners successfully");

            return banners;

        } catch (error) {
            logError(
                "Failed to fetch visible banners",
                error
            );

            throw error;
        }
    }
}

module.exports = BannerService;
