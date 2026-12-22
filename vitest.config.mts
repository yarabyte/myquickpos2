import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["tests/unit/**/*.{test,spec}.ts", "tests/unit/**/*.{test,spec}.tsx"],
    setupFiles: ["./tests/setup/unit.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: [
        "src/lib/env.ts",
        "src/lib/logger.ts",
        "src/lib/security-headers.ts",
        "src/lib/phone.ts",
        "src/lib/rbac.ts",
        "src/lib/money.ts",
        "src/lib/utils.ts",
        "src/lib/branding-css.ts",
        "src/lib/crypto-token.ts",
        "src/server/domain/otp.ts",
        "src/server/domain/pin.ts",
        "src/server/domain/elevation.ts",
        "src/server/domain/branding.ts",
        "src/server/domain/change.ts",
        "src/server/domain/discount.ts",
        "src/server/domain/order-fsm.ts",
        "src/server/domain/order-lines.ts",
        "src/server/domain/split-bill.ts",
        "src/server/domain/receipt-html.ts",
        "src/server/domain/report-z.ts",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 80,
        branches: 70,
      },
    },
  },
});
