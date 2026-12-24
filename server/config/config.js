require("dotenv").config();

function positiveInt(name, fallback, maximum) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) throw new Error("Invalid " + name);
  return value;
}

const production = process.env.NODE_ENV === "production";
const callbackUrl = process.env.GOOGLE_CALLBACK_URL ||
  (!production && "http://localhost:" + (process.env.PORT || 8888) + "/api/auth/google/callback");
if (!callbackUrl || !URL.canParse(callbackUrl)) throw new Error("Invalid GOOGLE_CALLBACK_URL");
const callback = new URL(callbackUrl);
if (callback.username || callback.password || callback.hash || callback.search ||
    (callback.protocol !== "https:" && (production || callback.protocol !== "http:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(callback.hostname)))) {
  throw new Error("Invalid GOOGLE_CALLBACK_URL");
}
const otpSecret = process.env.OTP_SECRET || (!production && process.env.JWT_USER_SECRET);
if (production && (!otpSecret || Buffer.byteLength(otpSecret) < 32 ||
    [process.env.JWT_USER_SECRET, process.env.JWT_ADMIN_SECRET].includes(otpSecret))) {
  throw new Error("Configure an independent OTP_SECRET of at least 32 bytes");
}

const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
if ((production && !webhookSecret?.trim()) || (webhookSecret &&
    [process.env.RazorPay_api_secret, process.env.RazorPay_api_key].includes(webhookSecret))) {
  throw new Error("Configure a separate RAZORPAY_WEBHOOK_SECRET");
}

const searchProvider = process.env.CATALOG_SEARCH_PROVIDER || "elasticsearch";
if (!["elasticsearch", "atlas"].includes(searchProvider)) {
  throw new Error("Invalid CATALOG_SEARCH_PROVIDER");
}

module.exports = {
  searchProvider,
  atlasSearch: {
    timeoutMS: positiveInt("ATLAS_SEARCH_TIMEOUT_MS", 500, 10000),
    indexes: {
      product: "nexora_products_search",
      category: "nexora_categories_search",
      subcategory: "nexora_subcategories_search",
    },
  },
  otp: { secret: otpSecret, attempts: positiveInt("OTP_MAX_ATTEMPTS", 5, 20) },
  PORT: process.env.PORT,
  elasticsearch: {
    url: process.env.ELASTICSEARCH_URL,
    username: process.env.ELASTICSEARCH_USERNAME,
    password: process.env.ELASTICSEARCH_PASSWORD,
    apiKey: process.env.ELASTICSEARCH_API_KEY,
    caPath: process.env.ELASTICSEARCH_CA_PATH,
    sync: process.env.ELASTICSEARCH_SYNC !== "false",
  },
  REDIS_URL: process.env.REDIS_URL,
  MongoUrl: process.env.MongoUrl,
  rateLimiting: require("./rateLimiting"),

  Nodemailer: {
    EMAIL_password: process.env.EMAIL_password,
    EMAIL_host: process.env.EMAIL_host,
    EMAIL_port: process.env.EMAIL_port,
    EMAIL_user: process.env.EMAIL_user,
    EMAIL_secure: process.env.EMAIL_secure,
    EMAIL_from: process.env.EMAIL_from,
  },

    FRONTEND_URL: process.env.FRONTEND_URL,
    ADMIN_URL:process.env.ADMIN_APP_URL,

    JWT: {
    USER_SECRET: process.env.JWT_USER_SECRET ,
    ADMIN_TTL: positiveInt("JWT_ADMIN_TTL_SECONDS", 1800, 3600),
    ADMIN_SECRET: process.env.JWT_ADMIN_SECRET ,
    EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",
  },

   CORS: {
    ORIGIN:
      process.env.FRONTEND_URL && process.env.ADMIN_APP_URL
        ? [process.env.FRONTEND_URL, process.env.ADMIN_APP_URL]
        : ["http://localhost:5173", "http://localhost:5174"],
    CREDENTIALS: true,
    METHODS: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    ALLOWED_HEADERS: ["Content-Type", "Authorization", "X-Requested-With"],
  },

  google:{
    callbackURL: callback.href,
    clientID:process.env.clientID,
    clientSecret:process.env.clientSecret
  },

  admin:{
    enabled: process.env.ENABLE_ADMIN_SEED === "true",
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD
  },

  UncategorisedId: process.env.UncategorisedId,

  cloudinary:{
      cloud_name:process.env.Cloudinary_cloud_name,
      api_key:process.env.Cloudinary_api_key,
      api_secret:process.env.Cloudinary_api_secret
  },

  RazorPay:{
    webhookSecret,
    timeout: positiveInt("RAZORPAY_TIMEOUT_MS", 5000, 15000),
    batch: positiveInt("RAZORPAY_RECONCILE_BATCH", 10, 50),
    api_key:process.env.RazorPay_api_key,
    api_secret:process.env.RazorPay_api_secret
  }
  


};