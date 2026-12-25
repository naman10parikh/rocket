/**
 * An empty SHA passed to rocket_verify is a failed lookup. It must answer NO-GO, never fall back to the SHA
 * recorded in deployed.json and answer GO. Runs a copy of dist/, so the real run log is untouched: another test
 * file counts the lines in that log at the same time.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const SHA = "abc1230000000000000000000000000000000000";

test("rocket_verify: an empty SHA is NO-GO, not the recorded SHA", () => {
  const root = mkdtempSync(join(tmpdir(), "rocket-verify-"));
  try {
    writeFileSync(join(root, "dsip.json"), "{}"); // the repo-root marker
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    cpSync(DIST, join(root, "dist"), { recursive: true });
    const target = join(root, "app");
    mkdirSync(target);
    writeFileSync(join(target, "deployed.json"), JSON.stringify({ headSha: SHA, deployedSha: SHA }));

    const isError = (shas: Record<string, unknown>): boolean => {
      const req = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "rocket_verify", arguments: { target, ...shas } } };
      const r = spawnSync(process.execPath, [join(root, "dist", "mcp-server.js")], { input: JSON.stringify(req) + "\n", encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return (JSON.parse(r.stdout) as { result: { isError: boolean } }).result.isError;
    };

    assert.equal(isError({}), false, "the recorded SHAs match, so with no SHA args it is GO");
    assert.equal(isError({ deployedSha: SHA }), false, "a real live SHA that matches is still GO");
    assert.equal(isError({ deployedSha: "" }), true, "an empty live SHA must not be GO");
    assert.equal(isError({ expectedSha: "" }), true, "an empty expected SHA must not be GO");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
