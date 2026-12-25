/** An ADD or CREATE must not hide a destructive change on the same line. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { classifyMigration } from "../dist/core/expand-contract.js";

test("expand-contract: MODIFY, CHANGE and other DROPs next to an addition are refused", () => {
  const diffs = [
    "ALTER TABLE users MODIFY age tinyint, ADD COLUMN mail varchar(255);",
    "ALTER TABLE users ADD COLUMN mail varchar(255), CHANGE name full_name text;",
    "CREATE TABLE people (id int); DROP VIEW user_names;",
    "ALTER TABLE users ADD COLUMN mail text; DROP SCHEMA legacy CASCADE;",
  ];
  for (const diff of diffs) {
    const r = classifyMigration(diff, true);
    assert.equal(r.reversibleWithinDeploy, false, diff);
    assert.ok(r.refusal, `must refuse: ${diff}`);
  }
});

test("expand-contract: two additions on one line stay additive", () => {
  assert.equal(classifyMigration("ALTER TABLE users ADD COLUMN change_note text, ADD COLUMN drop_reason text;").refusal, null);
});
