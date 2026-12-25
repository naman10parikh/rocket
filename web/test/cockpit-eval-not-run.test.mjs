/**
 * When the live eval run gives no result, /api/evals must still serve the baseline grid, but never as a pass.
 * Boots a copy of web/api.js in a temp repo that has a baseline and no eval/run.mjs, so the run prints nothing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = join(dirname(fileURLToPath(import.meta.url)), "..", "api.js");
const PORT = 7851;

test("component(failure): an eval run with no result is not shown as PASS or CI green", async () => {
  const repo = mkdtempSync(join(tmpdir(), "rocket-cockpit-"));
  let server;
  try {
    mkdirSync(join(repo, "web"));
    mkdirSync(join(repo, "eval"));
    writeFileSync(join(repo, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(repo, "eval", "baseline.json"), JSON.stringify({ scores: { G1: 1 } }));
    copyFileSync(API, join(repo, "web", "api.js"));
    server = spawn(process.execPath, [join(repo, "web", "api.js")], {
      env: { ...process.env, ROCKET_COCKPIT_PORT: String(PORT) },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await once(server.stdout, "data"); // the banner is printed on listen
    const res = await fetch(`http://127.0.0.1:${PORT}/api/evals`);
    assert.equal(res.status, 200, "the baseline grid is still served");
    const body = await res.json();
    assert.equal(body.tasks.length, 1);
    assert.equal(body.tasks[0].baseline, 1);
    assert.notEqual(body.tasks[0].result, "PASS", "a task that did not run is not a pass");
    assert.equal(body.ciBlocking, false, "no live run means no CI-green claim");
  } finally {
    server?.kill("SIGKILL");
    rmSync(repo, { recursive: true, force: true });
  }
});
