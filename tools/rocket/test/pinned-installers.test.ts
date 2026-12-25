/**
 * A script piped from the web into a shell runs with the job's own rights, and the acceptance job holds a key.
 * So each one is fetched at a commit, which cannot change, and never at a branch or a tag, which can.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = join(TOOL, "..", "..", ".github", "workflows");

test("every script fetched from GitHub and run is fetched at a commit", () => {
  const files = readdirSync(WORKFLOWS).map((name) => join(WORKFLOWS, name));
  files.push(join(TOOL, "dist", "sandbox", "e2b-runner.js"));
  const refs = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/raw\.githubusercontent\.com\/[^/\s]+\/[^/\s]+\/([^/\s]+)\//g)].map((m) => m[1]),
  );
  assert.notEqual(refs.length, 0);
  assert.deepEqual(refs.filter((ref) => !/^[0-9a-f]{40}$/.test(ref)), []);
});
