/** An empty --candidate is a mistake in the caller's CI, not a request to grade rocket's own golden tasks. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runEvalGate } from "../dist/commands/eval-gate.js";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("eval-gate: an empty --candidate is refused, never a PASS", () => {
  const r = runEvalGate({ baseline: join(REPO_ROOT, "eval", "baseline.json"), candidate: "" });
  assert.equal(r.ok, false, `an empty candidate must not pass: ${r.summary}`);
  assert.match(r.summary, /--candidate is empty/);
});
