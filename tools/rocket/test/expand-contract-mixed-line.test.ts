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
    "ALTER TABLE users ADD COLUMN mail text, RENAME TO people;",
    "ALTER TABLE users ADD COLUMN mail text, ALTER age SET NOT NULL;",
    "CREATE TABLE people (id int); ALTER TABLE users ENABLE ROW LEVEL SECURITY;",
    "ALTER TABLE users ADD COLUMN mail text\n  NOT NULL;",
    "ALTER TABLE users ADD COLUMN mail text,\n  MODIFY COLUMN age tinyint;",
    "ALTER TABLE users ADD COLUMN mail text,\n  ALTER age SET NOT NULL, ADD COLUMN nick text;",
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

test("expand-contract: a new column named type, or a second addition after a semicolon, stays additive", () => {
  assert.equal(classifyMigration("ALTER TABLE events ADD COLUMN type text;").refusal, null);
  assert.equal(classifyMigration("ALTER TABLE posts ADD COLUMN body text; ALTER PUBLICATION live ADD TABLE posts;").refusal, null);
});

test("expand-contract: a statement that deletes rows is refused, alone or beside an addition", () => {
  const diffs = [
    "TRUNCATE users;",
    "ALTER TABLE users ADD COLUMN mail text;\nTRUNCATE TABLE sessions;",
    "CREATE TABLE people (id int); truncate only people cascade;",
    "ALTER TABLE users ADD COLUMN mail text;\nDELETE FROM users WHERE mail IS NULL;",
    "ALTER TABLE users ADD COLUMN mail text;\nDELETE\n  FROM users;",
    "ALTER TABLE users ADD COLUMN mail text;\nWITH old AS (DELETE FROM users RETURNING *) INSERT INTO past SELECT * FROM old;",
    "+TRUNCATE TABLE users;",
  ];
  for (const diff of diffs) assert.ok(classifyMigration(diff).refusal, `must refuse: ${diff}`);
});

test("expand-contract: ON DELETE CASCADE, or a column named truncate, is still an addition", () => {
  assert.equal(classifyMigration("ALTER TABLE posts ADD COLUMN owner int REFERENCES users (id) ON DELETE CASCADE;").refusal, null);
  assert.equal(classifyMigration("ALTER TABLE posts ADD COLUMN truncate boolean, ADD COLUMN delete_after date;").refusal, null);
});
