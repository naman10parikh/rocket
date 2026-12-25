/** wire's detect gate: a folder with no Node project is refused, and its files are left alone. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runWire } from "../dist/commands/wire.js";

test("wire: a repo with no package.json is refused and its deploy.yml is untouched", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-detect-gate-"));
  try {
    const workflow = join(dir, ".github", "workflows", "deploy.yml");
    mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
    writeFileSync(join(dir, "pyproject.toml"), "[project]\nname = 'x'\n");
    writeFileSync(workflow, "name: python deploy\n");

    const r = runWire({ target: dir });

    assert.equal(r.ok, false);
    assert.match(r.summary, /no package\.json/);
    assert.equal(readFileSync(workflow, "utf8"), "name: python deploy\n");
    assert.equal(existsSync(join(dir, "vercel.json")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
