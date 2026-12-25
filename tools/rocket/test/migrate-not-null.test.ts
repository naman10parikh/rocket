/** A new NOT NULL column needs a default, or the migration-safety skill's three-phase plan. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { runMigratePlan } from "../dist/commands/migrate-plan.js";

test("migrate-plan: a NOT NULL column with no default is refused in one deploy", () => {
  for (const diff of [
    "ALTER TABLE users ADD COLUMN age int NOT NULL;",
    "ALTER TABLE users ADD price numeric(10,2) NOT NULL;",
    "ALTER TABLE users ADD COLUMN a int DEFAULT 0, ADD COLUMN b int NOT NULL;",
  ]) {
    const r = runMigratePlan({ diff });
    assert.equal(r.ok, false, `must be refused: ${diff}`);
    const phases = r.data.phases as Array<{ action: string }>;
    assert.equal(phases.length, 3);
    assert.match(phases[0].action, /nullable first/, "the plan must say how to add the column safely");
    assert.match(phases[2].action, /set the backfilled column to NOT NULL/);
  }
});

test("migrate-plan: a NOT NULL column that fills itself, or a nullable one, stays additive", () => {
  for (const diff of [
    "ALTER TABLE users ADD COLUMN age int NOT NULL DEFAULT 0;",
    "ALTER TABLE users ADD COLUMN age int DEFAULT 0 NOT NULL;",
    "ALTER TABLE users ADD COLUMN n bigserial NOT NULL;",
    "ALTER TABLE users ADD COLUMN email text;",
    "ALTER TABLE users ADD CONSTRAINT age_set CHECK (age IS NOT NULL) NOT VALID;",
  ]) {
    assert.equal(runMigratePlan({ diff }).ok, true, `must stay additive: ${diff}`);
  }
});
