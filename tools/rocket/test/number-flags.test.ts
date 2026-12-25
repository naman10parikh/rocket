/** A number flag the CLI cannot read is refused: dropping it would loosen the limit the caller asked for. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");
const REPO_ROOT = join(HERE, "..", "..", "..");
const rocket = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", cwd: REPO_ROOT });

test("cli: a number flag that is not a number is refused", () => {
  const gate = ["eval-gate", "--baseline", "eval/baseline.json", "--candidate", "eval/fixtures/within-baseline.json"];
  for (const args of [
    ["preview", "reap", "--repo", "acme/app", "--older-than", "30d"],
    ["preview", "reap", "--repo", "acme/app", "--older-than", ""],
    [...gate, "--floor", ""],
  ]) {
    const r = rocket(...args);
    assert.notEqual(r.status, 0, `must be refused: ${JSON.stringify(args)} gave ${r.stdout}`);
    assert.match(r.stderr, /must be a number/);
  }
});

test("cli: a good number flag still works", () => {
  const r = rocket("preview", "reap", "--repo", "acme/app", "--older-than", "30", "--json");
  assert.equal(r.status, 0);
  assert.equal((JSON.parse(r.stdout) as { olderThanDays: number }).olderThanDays, 30);
});
