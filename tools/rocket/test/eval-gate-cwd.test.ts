/** eval-gate must grade rocket's own golden tasks from any folder, and must show the gate's error when it has one. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

test("eval-gate: works from another folder, and a missing baseline is named, not called a FAIL", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-gate-cwd-"));
  try {
    const own = spawnSync(process.execPath, [CLI, "eval-gate", "--json"], { encoding: "utf8", cwd: dir });
    assert.equal(own.status, 0, `rocket's own golden tasks must pass from any folder: ${own.stdout}${own.stderr}`);

    const missing = spawnSync(process.execPath, [CLI, "eval-gate", "--baseline", "nope.json"], { encoding: "utf8", cwd: dir });
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, /no baseline at nope\.json/);
    assert.doesNotMatch(missing.stdout, /eval-gate: FAIL/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
