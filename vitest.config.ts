import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Live API tests run separately: npm run test:e2e
    exclude: [...configDefaults.exclude, "test/e2e/**"],
  },
});
