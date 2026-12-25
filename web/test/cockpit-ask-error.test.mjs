/** A search that breaks after printing a hit must reach the Ask view as an error, not as a short answer. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = join(dirname(fileURLToPath(import.meta.url)), "..", "api.js");
const PORT = 7865;

test("ask: a search that fails after printing a hit is an error", { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "cockpit-ask-error-"));
  for (const d of ["web", "scripts"]) mkdirSync(join(dir, d));
  copyFileSync(API, join(dir, "web", "api.js"));
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  writeFileSync(join(dir, "scripts", "memory-search.sh"), 'echo "[1] brain/A.md (score: 6)"\nexit 1\n');
  const child = spawn(process.execPath, [join(dir, "web", "api.js")], {
    env: { ...process.env, ROCKET_COCKPIT_PORT: String(PORT) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve); // the banner prints once it listens
      child.once("exit", () => reject(new Error("fixture cockpit exited")));
    });
    const body = await (await fetch(`http://127.0.0.1:${PORT}/api/ask?q=rollback`)).json();
    assert.ok(body.error, "the failure is reported");
    assert.deepEqual(body.hits, [], "partial hits are not served as the answer");
  } finally {
    child.kill("SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  }
});
