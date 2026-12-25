/** wire on an npm project: `npm ci` and the npm cache need a lockfile, so they are written only when there is one. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runWire } from "../dist/commands/wire.js";

// The workflow is written before the actionlint gate, so this reads the file and never needs actionlint.
function wiredWorkflow(lockfile: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), "rocket-no-lock-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", dependencies: { next: "15.0.0" } }));
    if (lockfile) writeFileSync(join(dir, lockfile), "{}\n");
    runWire({ target: dir });
    return readFileSync(join(dir, ".github", "workflows", "deploy.yml"), "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("wire: no lockfile gives npm install and no npm cache", () => {
  const text = wiredWorkflow(null);
  assert.match(text, /run: npm install$/m);
  assert.doesNotMatch(text, /npm ci/);
  assert.doesNotMatch(text, /^\s+cache: npm$/m);
});

test("wire: an npm lockfile keeps npm ci and the npm cache", () => {
  for (const lockfile of ["package-lock.json", "npm-shrinkwrap.json"]) {
    const text = wiredWorkflow(lockfile);
    assert.match(text, /run: npm ci$/m);
    assert.match(text, /^\s+cache: npm$/m);
  }
});
