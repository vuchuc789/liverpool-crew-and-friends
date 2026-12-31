import { migrate } from "drizzle-orm/neon-http/migrator";
import { getDb } from "../db/index";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Set it before running migrations.");
  process.exit(1);
}

try {
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  console.log("Migrations applied successfully.");
} catch (error) {
  console.error("Failed to apply migrations:", error);
  process.exit(1);
}
