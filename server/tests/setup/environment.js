// The application normally loads server/.env during import.
jest.mock("dotenv", () => ({ config: () => ({ parsed: {} }) }));

const unused = [
  "CATALOG_SEARCH_PROVIDER", "ATLAS_SEARCH_TIMEOUT_MS",
  "RAZORPAY_TIMEOUT_MS", "RAZORPAY_RECONCILE_BATCH", "RAZORPAY_WEBHOOK_SECRET",
  "OTP_SECRET", "OTP_MAX_ATTEMPTS", "GOOGLE_CALLBACK_URL", "JWT_ADMIN_TTL_SECONDS",
  "MongoUrl", "REDIS_URL", "ELASTICSEARCH_URL", "ELASTICSEARCH_API_KEY",
  "ELASTICSEARCH_USERNAME", "ELASTICSEARCH_PASSWORD", "ELASTICSEARCH_CA_PATH",
  "Cloudinary_cloud_name", "Cloudinary_api_key", "Cloudinary_api_secret",
  "EMAIL_host", "EMAIL_port", "EMAIL_user", "EMAIL_password", "EMAIL_secure",
  "EMAIL_from", "ENABLE_ADMIN_SEED", "ADMIN_EMAIL", "ADMIN_PASSWORD", "UncategorisedId",
  "FRONTEND_URL", "ADMIN_APP_URL", "TRUST_PROXY_ADDRESSES", "PORT",
];
for (const name of Object.keys(process.env)) {
  if (unused.includes(name) || name.startsWith("RATE_LIMIT_")) delete process.env[name];
}

Object.assign(process.env, {
  NODE_ENV: "test",
  ELASTICSEARCH_SYNC: "false",
  JWT_USER_SECRET: "nexora-jest-user-secret",
  JWT_ADMIN_SECRET: "nexora-jest-admin-secret",
  JWT_EXPIRES_IN: "7d",
  RAZORPAY_WEBHOOK_SECRET: "fixture-hook-only",
  RazorPay_api_key: "rzp_test_invalid",
  RazorPay_api_secret: "test-only",
  clientID: "test-only",
  clientSecret: "test-only",
  GROQ_API_KEY: "test-only",
  GROQ_MODEL: "test-only",
});

// Fixtures create indexes after connecting. Unmocked queries fail immediately.
require("mongoose").set({ bufferCommands: false, autoCreate: false, autoIndex: false });

jest.mock("cloudinary", () => ({
  v2: {
    config() {},
    uploader: {
      async upload() { throw new Error("Mock Cloudinary uploads in the test."); },
      async destroy() { throw new Error("Mock Cloudinary deletes in the test."); },
    },
  },
}));

jest.mock("../../config/razorpay", () => ({
  api: { rq: { async post() { throw new Error("Mock refund requests in the test."); } } },
  payments: {
    async fetchMultipleRefund() { throw new Error("Mock refund history in the test."); },
    async fetchRefund() { throw new Error("Mock refund retrieval in the test."); },
    async fetch() { throw new Error("Mock Razorpay payment retrieval in the test."); },
  },
  orders: {
    async create() { throw new Error("Mock Razorpay order creation in the test."); },
    async fetchPayments() { throw new Error("Mock Razorpay order payments in the test."); },
  },
}));

jest.mock("nodemailer", () => ({
  createTransport() {
    return {
      async sendMail() { throw new Error("Mock email delivery in the test."); },
    };
  },
}));

jest.mock("groq-sdk", () => class Groq {
  chat = {
    completions: {
      async create() { throw new Error("Mock Groq completions in the test."); },
    },
  };
});

jest.mock("redis", () => ({
  createClient() { throw new Error("Enable the dedicated Redis fixture in the integration suite."); },
}));
