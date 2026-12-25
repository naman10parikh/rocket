/**
 * The Eval scores view must not say "no regression" when nothing was compared. Boots the real cockpit and the
 * real golden-task runner on a small fixture repo, then draws web/app.js on a stub DOM to read the banner.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Draw one view of web/app.js and resolve with its text. */
function drawPage(base, hash) {
  class Node {
    kids = [];
    append(kid) {
      this.kids.push(kid);
    }
    replaceChildren() {}
    setAttribute() {}
    addEventListener() {}
  }
  const textOf = (n) => (n == null ? "" : (n.text ?? n.kids.map(textOf).join(" ")));
  return new Promise((resolve) => {
    const view = new Node();
    view.replaceChildren = (...kids) => {
      if (kids[0].className !== "loading") resolve(kids.map(textOf).join(" "));
    };
    const document = {
      body: new Node(),
      createElement: () => new Node(),
      createTextNode: (text) => Object.assign(new Node(), { text }),
      querySelector: () => view,
      querySelectorAll: () => [],
    };
    vm.runInNewContext(readFileSync(join(REPO, "web", "app.js"), "utf8"), {
      Node,
      document,
      window: { addEventListener() {} },
      location: { hash },
      fetch: (url) => fetch(base + url),
    });
  });
}

/** A repo with one golden task (G1, passing); returns the evals JSON and the text of the page. */
async function evalsWith(baselineText, port) {
  const dir = mkdtempSync(join(tmpdir(), "cockpit-verdict-"));
  for (const d of ["web", "brain", "eval", "eval/golden"]) mkdirSync(join(dir, d));
  copyFileSync(join(REPO, "web", "api.js"), join(dir, "web", "api.js"));
  copyFileSync(join(REPO, "eval", "run.mjs"), join(dir, "eval", "run.mjs"));
  symlinkSync(join(REPO, "tools"), join(dir, "tools")); // the runner imports the built cores
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  writeFileSync(join(dir, "brain", "A.md"), "rollback first\n");
  writeFileSync(
    join(dir, "eval", "golden", "g1.yml"),
    "id: G1\nlevel: L1\ntier: ci\ncommand: knowledge\nsource: brain/A.md\nexpect_match: rollback\n"
  );
  if (baselineText !== null) writeFileSync(join(dir, "eval", "baseline.json"), baselineText);
  const child = spawn(process.execPath, [join(dir, "web", "api.js")], {
    env: { ...process.env, ROCKET_COCKPIT_PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await new Promise((resolve, reject) => {
      child.stdout.once("data", resolve); // the banner prints once it listens
      child.once("exit", () => reject(new Error("fixture cockpit exited")));
    });
    const base = `http://127.0.0.1:${port}`;
    const body = await (await fetch(base + "/api/evals")).json();
    return { body, page: await drawPage(base, "#/evals") };
  } finally {
    child.kill("SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  }
}

test("evals: a baseline task the live run never ran is NOT RUN, never PASS", { timeout: 30_000 }, async () => {
  const { body, page } = await evalsWith(JSON.stringify({ gate: "no-regression", scores: { G1: 1, G2: 1 } }), 7861);
  const row = (id) => body.tasks.find((t) => t.id === id);
  assert.deepEqual(row("G1"), { id: "G1", baseline: 1, live: 1, delta: 0, result: "PASS" });
  assert.deepEqual(row("G2"), { id: "G2", baseline: 1, live: null, delta: null, result: "NOT RUN" });
  assert.match(page, /BASELINE TASKS THAT DID NOT RUN: 1/);
  assert.doesNotMatch(page, /no regression vs baseline/);
});

test("evals: with every baseline task run and passing, the page still says no regression", { timeout: 30_000 }, async () => {
  const { page } = await evalsWith(JSON.stringify({ gate: "no-regression", scores: { G1: 1 } }), 7862);
  assert.match(page, /no regression vs baseline — CI green/);
});

test("evals: a missing or broken baseline is named, never shown as no regression", { timeout: 30_000 }, async () => {
  for (const [text, port] of [[null, 7863], ["{ broken", 7864]]) {
    const { body, page } = await evalsWith(text, port);
    assert.equal(body.hasBaseline, false);
    assert.match(page, /NO BASELINE/);
    assert.doesNotMatch(page, /no regression vs baseline/);
  }
});
