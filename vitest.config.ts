import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { testEnv } from "./tests/helpers/env";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    // Fails fast if .env.test.local or its DATABASE_URL is missing.
    env: { ...testEnv(), OPENROUTER_API_KEY: "" },
    globalSetup: ["tests/helpers/global-setup.ts"],
    // Test files share the recon-test database, so they run one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
