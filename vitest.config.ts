import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts") } },
  test: {
    environment: "node",
    include: process.env.TEST_DATABASE_URL ? ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"] : ["tests/unit/**/*.test.ts"],
    globalSetup: process.env.TEST_DATABASE_URL ? ["tests/integration/global-setup.ts"] : [],
    env: process.env.TEST_DATABASE_URL ? { DATABASE_URL: process.env.TEST_DATABASE_URL, APP_ENV: "test", SESSION_SECRET: "test-secret-test-secret-test-secret-32", MOCK_WEBHOOK_SECRET: "mock-test" } : { SESSION_SECRET: "test-secret-test-secret-test-secret-32" },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
