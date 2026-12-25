/**
 * The nightly RSI run must not report 'no regression' when the golden-task runner crashed.
 * Runs a copy of the engine and the real gate in a temp repo, with a broken runner and no gh or actionlint on PATH.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("rsi: a crashed golden-task runner is a FLAG, not GREEN", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-rsi-crash-"));
  try {
    for (const d of ["workflows", "brain", "eval/dist", "bin"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(dir, "brain", "TOOL-MATRIX.md"), "# matrix\n");
    copyFileSync(join(REPO_ROOT, "workflows", "rsi.workflow.js"), join(dir, "workflows", "rsi.workflow.js"));
    copyFileSync(join(REPO_ROOT, "eval", "dist", "gate.js"), join(dir, "eval", "dist", "gate.js"));
    writeFileSync(join(dir, "eval", "baseline.json"), JSON.stringify({ scores: { G1: 1, G2: 1 } }));
    writeFileSync(join(dir, "eval", "run.mjs"), 'await import("./missing-core.js");\n');
    symlinkSync(process.execPath, join(dir, "bin", "node"));

    const r = spawnSync(process.execPath, [join(dir, "workflows", "rsi.workflow.js"), "--json"], {
      encoding: "utf8",
      env: { ...process.env, PATH: join(dir, "bin") },
    });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    const step = out.steps.find((s: { name: string }) => s.name === "run-eval-pyramid");
    assert.equal(step.ok, false, `the eval step must fail when no task ran, got: ${step.detail}`);
    assert.equal(out.decision, "FLAG");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
