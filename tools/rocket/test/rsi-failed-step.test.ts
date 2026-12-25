/**
 * The RSI engine must not log GREEN when one of its own steps failed.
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

test("rsi: a missing eval baseline is a FLAG, never GREEN or 'no regression'", () => {
  const root = mkdtempSync(join(tmpdir(), "rocket-rsi-"));
  try {
    for (const d of ["workflows", "brain", "bin"]) mkdirSync(join(root, d));
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    writeFileSync(join(root, "brain", "TOOL-MATRIX.md"), "# TOOL-MATRIX\n");
    const script = join(root, "workflows", "rsi.workflow.js");
    copyFileSync(join(REPO, "workflows", "rsi.workflow.js"), script);
    // an empty PATH folder: gh and actionlint are absent, so those steps skip and nothing goes online.
    const r = spawnSync(process.execPath, [script, "--json"], { encoding: "utf8", env: { ...process.env, PATH: join(root, "bin") } });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.decision, "FLAG", "a failed step must not be logged as GREEN");
    const line = JSON.parse(readFileSync(join(root, "logs", "runs.jsonl"), "utf8").trim());
    assert.equal(line.decision, "FLAG");
    const proposal = readFileSync(join(root, out.proposal), "utf8");
    assert.doesNotMatch(proposal, /eval: no regression/, "nothing was compared, so nothing may be claimed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
