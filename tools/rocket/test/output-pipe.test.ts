/**
 * `emit` must have written its whole output when it returns, because the CLI calls process.exit straight after it.
 * Runs src/output.ts in a child process whose stdout is a pipe, so it needs no build and no installed packages.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const OUTPUT = new URL("../src/output.ts", import.meta.url).href;

/** Emit `size` bytes of payload the way cli.ts does, and check that the reader gets all of it. */
function checkWhole(size: number, before: string): void {
  const script = `
    import { emit } from ${JSON.stringify(OUTPUT)};
    ${before}
    process.exit(emit({ command: "audit", ok: false, summary: "big", data: { blob: "x".repeat(${size}), last: "end" } }, true));
  `;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stdout.endsWith("}\n"), `the output was cut off after ${r.stdout.length} characters`);
  const out = JSON.parse(r.stdout) as { blob: string; last: string };
  assert.equal(out.blob.length, size);
  assert.equal(out.last, "end");
}

test("emit --json far larger than a pipe buffer arrives whole when the process exits right after", () => {
  checkWhole(16 * 1024 * 1024, "");
});

test("emit --json arrives whole when stdout is already non-blocking", () => {
  // opening process.stdout sets the pipe to non-blocking, so a full pipe answers EAGAIN.
  checkWhole(1024 * 1024, "void process.stdout.writable;");
});
