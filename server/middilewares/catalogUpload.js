const multer = require("multer");
const { open, unlink } = require("node:fs/promises");
const { ValidationError } = require("../utils/errors");
const logger = require("../utils/logger");

const imageTypes = {
  "image/jpeg": bytes => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  "image/png": bytes => bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  "image/gif": bytes => ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6)),
  "image/webp": bytes => bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
  "image/avif": bytes => bytes.toString("ascii", 4, 8) === "ftyp" &&
    ["avif", "avis"].includes(bytes.toString("ascii", 8, 12)),
};

function invalidUpload(field, message) {
  return new ValidationError("Validation failed", [{ field, message }]);
}

async function checkImage(file) {
  const handle = await open(file.path, "r");
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header);
    if (!imageTypes[file.mimetype](header.subarray(0, bytesRead))) {
      throw invalidUpload(file.fieldname, "File content does not match its image type");
    }
  } finally {
    await handle.close();
  }
}

async function removeUploads(files) {
  await Promise.all(files.map(file => unlink(file.path).catch(error => {
    if (error.code !== "ENOENT") {
      logger.warn("Could not remove temporary catalog image", { code: error.code });
    }
  })));
}

function catalogUpload(field, count) {
  const upload = multer({
    storage: multer.diskStorage({}),
    limits: { fileSize: 5 * 1024 * 1024, files: count, fields: 12, fieldSize: 16 * 1024 },
    fileFilter: (_req, file, callback) => {
      if (!Object.hasOwn(imageTypes, file.mimetype)) {
        return callback(invalidUpload(field, "Upload a JPEG, PNG, GIF, WebP or AVIF image"));
      }
      callback(null, true);
    },
  });
  const parse = count === 1 ? upload.single(field) : upload.array(field, count);

  return (req, res, next) => {
    parse(req, res, async error => {
      if (error) {
        // Multer removes its temporary files when parsing fails.
        if (error instanceof multer.MulterError) {
          return next(invalidUpload(error.field || field, error.message));
        }
        if (/^(Multipart:|Unexpected end of (form|file)|Malformed part header)/.test(error.message)) {
          return next(invalidUpload(field, "Malformed multipart form"));
        }
        return next(error);
      }

      const files = req.files || (req.file ? [req.file] : []);
      try {
        await Promise.all(files.map(checkImage));
      } catch (error) {
        await removeUploads(files);
        return next(error);
      }

      res.once("finish", () => { void removeUploads(files); });
      res.once("close", () => {
        if (!res.writableFinished) void removeUploads(files);
      });
      next();
    });
  };
}

module.exports = catalogUpload;
