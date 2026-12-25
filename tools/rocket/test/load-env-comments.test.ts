/** A trailing comment in .env is not part of the value, and an empty key with a comment beside it stays unset. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadDotenv } from "../dist/load-env.js";

test("loadDotenv: drops trailing comments, keeps a # that belongs to the value", () => {
  const dir = mkdtempSync(join(tmpdir(), "rocket-env-"));
  const names = ["EMPTY", "PLAIN", "QUOTED", "HASH_IN_QUOTES", "HASH_IN_WORD", "SIMPLE"].map((n) => `ROCKET_T_${n}`);
  try {
    writeFileSync(join(dir, "dsip.json"), "{}"); // the repo-root marker
    writeFileSync(
      join(dir, ".env"),
      [
        "ROCKET_T_EMPTY= # get one from the dashboard",
        "ROCKET_T_PLAIN=abc # my key",
        'ROCKET_T_QUOTED="abc" # my key',
        'ROCKET_T_HASH_IN_QUOTES="a # b"',
        "ROCKET_T_HASH_IN_WORD=a#b",
        "ROCKET_T_SIMPLE='abc'",
      ].join("\n"),
    );
    const loaded = loadDotenv(dir);
    assert.ok(!loaded.includes("ROCKET_T_EMPTY"), "a comment is not a value");
    assert.equal(process.env.ROCKET_T_EMPTY, undefined);
    assert.equal(process.env.ROCKET_T_PLAIN, "abc");
    assert.equal(process.env.ROCKET_T_QUOTED, "abc");
    assert.equal(process.env.ROCKET_T_HASH_IN_QUOTES, "a # b");
    assert.equal(process.env.ROCKET_T_HASH_IN_WORD, "a#b");
    assert.equal(process.env.ROCKET_T_SIMPLE, "abc");
  } finally {
    for (const n of names) delete process.env[n];
    rmSync(dir, { recursive: true, force: true });
  }
});
