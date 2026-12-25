/** rollback must not hand out Vercel's steps for a lane it does not know. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { runRollback } from "../dist/commands/rollback.js";

test("rollback: an unknown lane is an error, not a Vercel plan", () => {
  for (const lane of ["Fly", "flyio", ""]) {
    const r = runRollback({ target: "./app", lane: lane as "fly" });
    assert.equal(r.ok, false, `lane "${lane}" must be refused`);
    assert.doesNotMatch(JSON.stringify(r), /Instant Rollback/);
  }
});

test("rollback: every listed lane, and no lane, still prints a plan", () => {
  for (const lane of [undefined, "vercel", "fly", "cloudflare", "railway"] as const) {
    assert.equal(runRollback({ target: "./app", lane }).ok, true, String(lane));
  }
});
