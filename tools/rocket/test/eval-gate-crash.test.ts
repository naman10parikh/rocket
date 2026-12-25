/**
 * The gate must not pass when the golden-task run it grades crashed (no output is no verdict).
 * Runs a copy of the built gate beside a runner that throws, so the real eval/ folder is not touched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("eval gate: a golden-task run that crashes is an error, never a PASS", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-gate-crash-"));
  try {
    mkdirSync(join(dir, "eval", "dist"), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));
    const gate = join(dir, "eval", "dist", "gate.js");
    copyFileSync(join(REPO_ROOT, "eval", "dist", "gate.js"), gate);
    writeFileSync(join(dir, "eval", "run.mjs"), 'throw new Error("golden run broke");\n');
    writeFileSync(join(dir, "eval", "baseline.json"), JSON.stringify({ scores: { G1: 1, G2: 1 } }));

    const r = spawnSync(process.execPath, [gate, "--json"], { encoding: "utf8", cwd: dir });
    assert.equal(r.status, 2, `a crashed run must exit 2, got ${r.status}: ${r.stdout}`);
    assert.match(r.stderr, /golden run broke/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
