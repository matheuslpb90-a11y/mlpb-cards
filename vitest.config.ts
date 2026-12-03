import { defineConfig } from "vitest/config";
import path from "node:path";

// Testes: npm test  (os testes com banco usam o Postgres de TEST_DATABASE_URL e são pulados sem ele)
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], testTimeout: 30000, fileParallelism: false },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/empty.ts"),
    },
  },
});
