const config = require('./config');
const cloudinary = require('cloudinary').v2;
const { ServiceUnavailableError } = require('../utils/errors');

cloudinary.config({
    cloud_name: config.cloudinary.cloud_name,
    api_key: config.cloudinary.api_key,
    api_secret: config.cloudinary.api_secret,
});

const uploadFile = async (filePath, options) => {
    try {
        const result = await cloudinary.uploader.upload(filePath, options);
        return result;
    } catch (error) {
        throw ServiceUnavailableError.fromProvider("Cloudinary", error);
    }
};

const destroyFile = async (publicId) => {
    try {
        const result = await cloudinary.uploader.destroy(publicId, {
            invalidate: true,
        });

        return result;
    } catch (error) {
        throw ServiceUnavailableError.fromProvider("Cloudinary", error);
    }
};

module.exports = {
    uploadFile,
    destroyFile,
};