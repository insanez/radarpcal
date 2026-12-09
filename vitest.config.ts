import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "apps/*/src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
})
