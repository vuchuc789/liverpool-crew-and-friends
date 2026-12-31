import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../db/index";
import { loadEnvFiles } from "./load-env";

loadEnvFiles();

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Set it before running migrations.");
  process.exit(1);
}

try {
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  console.log("Migrations applied successfully.");
} catch (error) {
  console.error("Failed to apply migrations:", error);
  process.exitCode = 1;
} finally {
  await closeDb();
}
