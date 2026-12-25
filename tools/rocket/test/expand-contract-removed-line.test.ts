/** A line removed from a schema file is a drop, whatever it used to create. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { classifyMigration } from "../dist/core/expand-contract.js";

test("expand-contract: a removed CREATE line in a diff is refused", () => {
  for (const diff of ["-CREATE TABLE audit_log (id int);", "-CREATE INDEX idx_email ON users(email);"]) {
    const r = classifyMigration(diff, true);
    assert.equal(r.reversibleWithinDeploy, false, diff);
    assert.ok(r.refusal, `must refuse: ${diff}`);
  }
});

test("expand-contract: an added CREATE line in a diff is still additive", () => {
  assert.equal(classifyMigration("+CREATE TABLE audit_log (id int);", true).refusal, null);
});
