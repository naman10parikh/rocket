/** Two equal placeholders ("unknown", "undefined") are not a verified deploy: they must be NO-GO. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { compareSha } from "../dist/core/sha-compare.js";

test("sha-compare: a placeholder that is not a hex SHA is never GO", () => {
  for (const word of ["unknown", "undefined"]) {
    assert.equal(compareSha({ headSha: word, deployedSha: word }).decision, "NO-GO", word);
  }
  assert.equal(compareSha({ headSha: "ABC1234", deployedSha: "abc1234" }).decision, "GO", "a real short SHA still matches");
});
