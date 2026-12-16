module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/{unit,integration}/**/*.test.js"],
  setupFiles: ["<rootDir>/tests/setup/environment.js"],
  clearMocks: true,
  restoreMocks: true,
  testTimeout: 10000,
  collectCoverageFrom: [
    "controllers/**/*.js", "middilewares/**/*.js", "models/**/*.js",
    "routes/**/*.js", "services/**/*.js", "src/**/*.js", "utils/**/*.js",
    "ai/**/*.js", "sockets/**/*.js",
  ],
  coverageDirectory: "coverage",
  coverageReporters: ["text", "lcov"],
};
