import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      { resolve: { alias }, test: { name: "engine", include: ["tests/engine/**/*.test.ts"] } },
      { resolve: { alias }, test: { name: "server", include: ["tests/server/**/*.test.ts"], fileParallelism: false, testTimeout: 30_000 } },
    ],
  },
});
