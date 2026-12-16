module.exports = {
  testEnvironment: "node",
  testMatch: ["**/test/**/*.test.js", "**/tests/**/*.test.js"],
  restoreMocks: true,
  clearMocks: true,
  testTimeout: 15000,
  coverageDirectory: "coverage",
  collectCoverageFrom: ["services/**/*.js", "controllers/**/*.js", "utils/**/*.js", "middilewares/**/*.js"],
};
