import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnvFiles } from "@/scripts/load-env";

const dirs: string[] = [];

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "lcf-env-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("loadEnvFiles", () => {
  it("loads .env.local and .env, with .env.local winning", () => {
    const dir = tempDir();
    writeFileSync(join(dir, ".env.local"), "LCF_TEST_LOCAL=local\nLCF_TEST_SHARED=local\n");
    writeFileSync(join(dir, ".env"), "LCF_TEST_BASE=base\nLCF_TEST_SHARED=base\n");
    delete process.env.LCF_TEST_LOCAL;
    delete process.env.LCF_TEST_BASE;
    delete process.env.LCF_TEST_SHARED;

    loadEnvFiles(dir);

    expect(process.env.LCF_TEST_LOCAL).toBe("local");
    expect(process.env.LCF_TEST_BASE).toBe("base");
    expect(process.env.LCF_TEST_SHARED).toBe("local");

    delete process.env.LCF_TEST_LOCAL;
    delete process.env.LCF_TEST_BASE;
    delete process.env.LCF_TEST_SHARED;
  });

  it("does not override an existing environment variable and ignores missing files", () => {
    const dir = tempDir();
    writeFileSync(join(dir, ".env.local"), "LCF_TEST_EXISTING=file\n");
    process.env.LCF_TEST_EXISTING = "existing";

    loadEnvFiles(dir);

    expect(process.env.LCF_TEST_EXISTING).toBe("existing");
    delete process.env.LCF_TEST_EXISTING;
  });
});
