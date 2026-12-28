/** A token inside a target URL must not reach the committable run log. Runs on a copy of the source, so it needs no build and the real log is untouched. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

test("logRun: hides the login part, the query and the fragment of a URL in target and evidence", async () => {
  const root = mkdtempSync(join(tmpdir(), "rocket-log-"));
  try {
    writeFileSync(join(root, "dsip.json"), "{}"); // the repo-root marker
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    copyFileSync(join(SRC, "log-run.ts"), join(root, "log-run.ts"));
    const { logRun } = await import(pathToFileURL(join(root, "log-run.ts")).href);
    const entry = { model: "deterministic", durationMs: 1, command: "rollback", decision: "GO" };
    const targets = [
      "https://x-access-token:not-a-real-token@github.com/acme/app.git",
      "https://user:not-a-real-token@with-at@github.com/acme/app.git",
      "https://app.example/path",
      "https://app.example/path?_vercel_share=not-a-real-token&b=1",
      "https://app.example/path#not-a-real-token",
      42, // a deployed.json target that is not text: logged as it is, never a crash
    ];
    for (const target of targets) logRun({ ...entry, evidence: `plan for ${target}`, target });

    const text = readFileSync(join(root, "logs", "runs.jsonl"), "utf8");
    assert.ok(!text.includes("not-a-real-token"), "the token is not in the log");
    const lines = text
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { target: unknown; evidence: string });
    const hidden = "https://***@github.com/acme/app.git";
    const shown = [hidden, hidden, "https://app.example/path", "https://app.example/path?***", "https://app.example/path#***", 42];
    assert.deepEqual(lines.map((l) => l.target), shown);
    assert.deepEqual(lines.map((l) => l.evidence), shown.map((target) => `plan for ${target}`));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
