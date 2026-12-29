import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.join(import.meta.dirname, "src"),
      // Next.js supplies this marker at build time; tests do not need it.
      "server-only": path.join(import.meta.dirname, "src/server/test-empty.ts"),
    },
  },
  test: { include: ["src/**/*.test.ts", "static/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 60_000 },
});
