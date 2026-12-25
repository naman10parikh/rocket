/** A short-form DROP next to an ADD on one line is still destructive. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { classifyMigration } from "../dist/core/expand-contract.js";

test("expand-contract: DROP <column> followed by ADD COLUMN on the same line is refused", () => {
  const diffs = [
    "ALTER TABLE users DROP email, ADD COLUMN mail text;",
    'ALTER TABLE users DROP "email" CASCADE, ADD COLUMN mail text;',
    "ALTER TABLE users DROP IF EXISTS email, ADD COLUMN mail text;",
  ];
  for (const diff of diffs) {
    const r = classifyMigration(diff, true);
    assert.equal(r.reversibleWithinDeploy, false, diff);
    assert.ok(r.refusal, `must refuse: ${diff}`);
  }
});

test("expand-contract: a column whose name starts with drop is still additive", () => {
  assert.equal(classifyMigration("ALTER TABLE users ADD COLUMN drop_reason text;").refusal, null);
});
