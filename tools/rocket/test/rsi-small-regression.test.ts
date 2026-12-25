/**
 * The nightly RSI run must flag a golden task that fails, even when the drop is inside the eval gate's limits.
 * Runs a copy of the engine and the real gate in a temp repo, with a stub runner and no gh or actionlint on PATH.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("rsi: one failed golden task out of ten is a FLAG, not GREEN", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-rsi-small-"));
  try {
    for (const d of ["workflows", "brain", "eval/dist", "bin"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(dir, "brain", "TOOL-MATRIX.md"), "# matrix\n");
    copyFileSync(join(REPO_ROOT, "workflows", "rsi.workflow.js"), join(dir, "workflows", "rsi.workflow.js"));
    copyFileSync(join(REPO_ROOT, "eval", "dist", "gate.js"), join(dir, "eval", "dist", "gate.js"));
    const scores = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`G${i + 1}`, 1]));
    writeFileSync(join(dir, "eval", "baseline.json"), JSON.stringify({ scores }));
    writeFileSync(
      join(dir, "eval", "run.mjs"),
      'process.stdout.write(JSON.stringify({ total: 10, failures: [{ id: "G3" }] }));\nprocess.exitCode = 1;\n',
    );
    symlinkSync(process.execPath, join(dir, "bin", "node"));

    const r = spawnSync(process.execPath, [join(dir, "workflows", "rsi.workflow.js"), "--json"], {
      encoding: "utf8",
      env: { ...process.env, PATH: join(dir, "bin") },
    });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.evalRegressed, true, "a failed golden task is a regression");
    assert.equal(out.decision, "FLAG");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
