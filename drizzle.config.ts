import { defineConfig } from "drizzle-kit"

export default defineConfig({
  dialect: "sqlite",
  schema: "./apps/api/src/database/schema.ts",
  out: "./migrations",
})
