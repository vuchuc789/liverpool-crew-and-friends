import { defineConfig } from "drizzle-kit";
import { loadEnvFiles } from "./scripts/load-env";

loadEnvFiles();

export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://placeholder",
  },
});
