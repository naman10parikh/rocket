/**
 * The MCP server must refuse an arg of the wrong type or outside its enum, never drop it: a dropped
 * `dryRun: "true"` or `lane: "netlify"` made rocket_wire write a real Vercel deploy into the target.
 * Runs a copy of the built ../dist (the test script runs `tsc` first) in a temp repo root, so the refusals are
 * logged there and not in the tracked logs/runs.jsonl, whose lines mcp-contract.test.ts counts at the same time.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");

for (const extra of [{ dryRun: "true" }, { lane: "netlify" }]) {
  test(`mcp: rocket_wire refuses ${JSON.stringify(extra)} and writes nothing`, () => {
    const root = mkdtempSync(join(tmpdir(), "rocket-mcp-arg-"));
    const dir = join(root, "target");
    try {
      mkdirSync(dir);
      cpSync(DIST, join(root, "dist"), { recursive: true });
      writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
      writeFileSync(join(root, "dsip.json"), "{}"); // findRepoRoot stops here, so logs/ lands in the temp root
      writeFileSync(join(dir, "vercel.json"), "mine\n");
      const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "rocket_wire", arguments: { target: dir, ...extra } } };
      const r = spawnSync(process.execPath, [join(root, "dist", "mcp-server.js")], { input: JSON.stringify(call) + "\n", encoding: "utf8" });
      const res = JSON.parse(r.stdout.trim());
      assert.equal(readFileSync(join(dir, "vercel.json"), "utf8"), "mine\n", "the existing vercel.json must be untouched");
      assert.equal(existsSync(join(dir, ".github")), false, "no workflow may be written");
      assert.equal(res.result.isError, true);
      assert.match(res.result.content[0].text, /must be/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
