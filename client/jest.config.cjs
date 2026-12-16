module.exports = {
  testEnvironment: "jsdom",
  testMatch: ["<rootDir>/src/tests/**/*.test.{ts,tsx}"],
  setupFilesAfterEnv: ["<rootDir>/src/tests/setupTests.ts"],
  transform: {
    "^.+\\.[jt]sx?$": ["babel-jest", { configFile: require.resolve("./babel.jest.cjs") }],
  },
  moduleNameMapper: {
    "\\.(css|sass|scss|less)$": "<rootDir>/src/tests/mocks/style.cjs",
    "\\.(svg|png|jpe?g|gif|webp|avif|woff2?)$": "<rootDir>/src/tests/mocks/asset.cjs",
  },
  clearMocks: true,
  restoreMocks: true,
  collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/tests/**", "!src/**/*.d.ts", "!src/main.tsx"],
  coverageReporters: ["text-summary", "lcov"],
};
