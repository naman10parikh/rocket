/**
 * wire on a pnpm repo that pins pnpm in package.json. pnpm/action-setup throws "Multiple versions of pnpm
 * specified" when its `version` input and the `packageManager` field differ, so only one may be given.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { detect, generateWorkflow } from "../dist/routing.js";

/** The workflow wire generates for a pnpm repo with this package.json (no actionlint needed). */
function workflowFor(pkg: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "rocket-pnpm-pin-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
    writeFileSync(join(dir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    return generateWorkflow(detect(dir, "vercel"), "bluegreen");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("wire: a repo that pins pnpm in packageManager gets no second pnpm version", () => {
  const text = workflowFor({ name: "x", packageManager: "pnpm@9.1.0" });
  // the setup step is followed directly by the next step: no `with:` block, no `version`.
  assert.match(text, /- uses: pnpm\/action-setup@[^\n]*\n {6}- uses: actions\/setup-node@/);
  assert.doesNotMatch(text, /^\s+version: /m);
});

test("wire: a pnpm repo with no pnpm pin still gets a pnpm version", () => {
  assert.match(workflowFor({ name: "x" }), /^ {10}version: 9$/m);
  assert.match(workflowFor({ name: "x", packageManager: "yarn@4.0.0" }), /^ {10}version: 9$/m);
});
