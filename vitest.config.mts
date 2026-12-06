import { defineConfig } from "vitest/config";

const root = new URL(".", import.meta.url).pathname.replace(/\/$/, "");

export default defineConfig({
  resolve: { alias: { "@": root, "server-only": `${root}/test/empty.ts` } },
  test: { include: ["test/**/*.test.ts"] },
});
