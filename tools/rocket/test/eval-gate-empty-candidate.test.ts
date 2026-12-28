/** An empty --candidate is a mistake in the caller's CI, not a request to grade rocket's own golden tasks. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runEvalGate } from "../dist/commands/eval-gate.js";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("eval-gate: an empty --candidate is refused, never a PASS", () => {
  const r = runEvalGate({ baseline: join(REPO_ROOT, "eval", "baseline.json"), candidate: "" });
  assert.equal(r.ok, false, `an empty candidate must not pass: ${r.summary}`);
  assert.match(r.summary, /--candidate is empty/);
});

test("eval-gate: scores written as text or as percentages, or an empty baseline, give no verdict, never a PASS", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-gate-scores-"));
  try {
    const save = (name: string, scores: unknown): string => {
      writeFileSync(join(dir, name), JSON.stringify({ scores }));
      return join(dir, name);
    };
    const good = save("good.json", { t1: 1, t2: 1, t3: 1 });
    const cases: Array<[string, string, RegExp]> = [
      [good, save("text.json", { t1: "1", t2: "0", t3: "0" }), /the candidate score for t1 is "1", not a number from 0 to 1/],
      [good, save("percent.json", { t1: 45, t2: 45, t3: 45 }), /the candidate score for t1 is 45, not a number from 0 to 1/],
      [save("empty.json", {}), good, /the baseline holds no scores/],
    ];
    for (const [baseline, candidate, why] of cases) {
      const r = runEvalGate({ baseline, candidate });
      assert.equal(r.ok, false, r.summary);
      assert.match(r.summary, why);
    }
    assert.equal(runEvalGate({ baseline: good, candidate: good }).ok, true, "real scores still pass");
    // a task that crashed leaves no score, and the mean of the rest must not hide it
    const partial = runEvalGate({ baseline: good, candidate: save("partial.json", { t1: 1 }) });
    assert.equal(partial.ok, false, partial.summary);
    assert.match(partial.summary, /the candidate has no score for t2, t3/);
    assert.equal(runEvalGate({ baseline: good, candidate: save("more.json", { t1: 1, t2: 1, t3: 1, t4: 1 }) }).ok, true, "a new task is fine");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
