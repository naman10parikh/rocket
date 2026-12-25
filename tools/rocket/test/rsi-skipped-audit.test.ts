/**
 * The RSI proposal must not call the workflows clean when the self-audit was skipped.
 * Runs a copy of workflows/rsi.workflow.js in a temp repo, so the real logs/ and proposals/ are not touched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("rsi: a skipped self-audit is reported as not checked, never as clean", () => {
  const root = mkdtempSync(join(tmpdir(), "rocket-rsi-"));
  try {
    for (const d of ["workflows", "bin"]) mkdirSync(join(root, d));
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    const script = join(root, "workflows", "rsi.workflow.js");
    copyFileSync(join(REPO, "workflows", "rsi.workflow.js"), script);
    // an empty PATH folder: actionlint is absent, so the self-audit step skips.
    const r = spawnSync(process.execPath, [script, "--json"], { encoding: "utf8", env: { ...process.env, PATH: join(root, "bin") } });
    assert.equal(r.status, 0, r.stderr);
    const proposal = readFileSync(join(root, JSON.parse(r.stdout).proposal), "utf8");
    assert.match(proposal, /SKIP \*\*self-audit\*\*/);
    assert.doesNotMatch(proposal, /actionlint-clean/);
    assert.match(proposal, /self-audit: NOT CHECKED/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
