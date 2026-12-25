/**
 * A live SHA too short to name one commit must never give a GO. Imports from ../dist, like core.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { compareSha } from "../dist/core/sha-compare.js";

const HEAD = "abc1234567890abcdef0000000000000000000000";

test("sha-compare: a cut-off live SHA (under 7 characters) → NO-GO, NEVER GO", () => {
  for (const deployedSha of ["a", "abc1", "abc123"]) {
    assert.equal(compareSha({ headSha: HEAD, deployedSha }).decision, "NO-GO", `"${deployedSha}" proves nothing`);
  }
  assert.equal(compareSha({ headSha: HEAD, deployedSha: "abc1234" }).decision, "GO", "a 7-character stamp still matches");
});
