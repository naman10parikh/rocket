/** wire never writes over a deploy.yml or vercel.json that somebody else wrote, and can run again over its own. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runWireLoop } from "../dist/routing.js";

const WORKFLOW = join(".github", "workflows", "deploy.yml");

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "rocket-own-files-"));
  mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", dependencies: { next: "15.0.0" } }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

const generate = (dir: string) => runWireLoop({ target: dir, strategy: "rolling" } as Parameters<typeof runWireLoop>[0]).steps.find((s) => s.step === "generate");

for (const [name, other] of [[WORKFLOW, "vercel.json"], ["vercel.json", WORKFLOW]] as const) {
  test(`wire: a repo with its own ${name} keeps it, and nothing is written`, () => {
    const dir = project({ [name]: "somebody's work\n" });
    try {
      const step = generate(dir);
      assert.equal(step?.ok, false);
      assert.match(step?.detail ?? "", /has its own/);
      assert.equal(readFileSync(join(dir, name), "utf8"), "somebody's work\n");
      assert.equal(existsSync(join(dir, other)), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("wire: a second run over its own files is no conflict", () => {
  const dir = project({});
  try {
    assert.equal(generate(dir)?.ok, true);
    assert.equal(generate(dir)?.ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
