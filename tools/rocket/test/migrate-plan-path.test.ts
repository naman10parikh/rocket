/** migrate-plan must fail when it could not read the diff it was pointed at. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runMigratePlan } from "../dist/commands/migrate-plan.js";

test("migrate-plan: a missing file or a folder is an error, a real file is still read", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-migrate-"));
  try {
    assert.equal(runMigratePlan({ diff: join(dir, "002.sql") }).ok, false, "a missing file must not pass");
    assert.equal(runMigratePlan({ diff: dir }).ok, false, "a folder must not pass");

    const file = join(dir, "001.sql");
    writeFileSync(file, "ALTER TABLE users ADD COLUMN email text;\n");
    assert.equal(runMigratePlan({ diff: file }).ok, true, "an additive file still passes");
    writeFileSync(file, "-- nothing to do\n");
    assert.equal(runMigratePlan({ diff: file }).ok, true, "a readable file with no change still passes");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
