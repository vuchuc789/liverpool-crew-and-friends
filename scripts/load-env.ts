import { existsSync } from "node:fs";
import { resolve } from "node:path";

export function loadEnvFiles(cwd = process.cwd()): void {
  const nodeEnv = process.env.NODE_ENV;
  const files = [
    nodeEnv ? `.env.${nodeEnv}.local` : null,
    ".env.local",
    nodeEnv ? `.env.${nodeEnv}` : null,
    ".env",
  ].filter((file): file is string => Boolean(file));

  for (const file of files) {
    const path = resolve(cwd, file);
    if (existsSync(path)) {
      process.loadEnvFile(path);
    }
  }
}
