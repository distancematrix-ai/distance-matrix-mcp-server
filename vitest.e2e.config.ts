import { defineConfig } from "vitest/config";

if (!process.env.DM_E2E_KEY) {
  throw new Error("Live API tests need DM_E2E_KEY set to a Distancematrix.ai API key.");
}

export default defineConfig({
  test: {
    include: ["test/e2e/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 30_000,
  },
});
