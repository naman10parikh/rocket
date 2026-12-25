/** The Run log must say when it shows only part of the audit trail. Draws web/app.js on a stub DOM. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");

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
    vm.runInNewContext(readFileSync(join(WEB, "app.js"), "utf8"), {
      Node,
      document,
      window: { addEventListener() {} },
      location: { hash },
      fetch: (url) => fetch(base + url),
    });
  });
}

/** Serve a log with this many runs; returns the runs JSON and the text of the page. */
async function runsWith(count, port) {
  const dir = mkdtempSync(join(tmpdir(), "cockpit-runs-"));
  for (const d of ["web", "logs"]) mkdirSync(join(dir, d));
  copyFileSync(join(WEB, "api.js"), join(dir, "web", "api.js"));
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  const lines = Array.from({ length: count }, (_, i) => JSON.stringify({ command: "verify", decision: "GO", evidence: `run-${i + 1}` }));
  writeFileSync(join(dir, "logs", "runs.jsonl"), lines.join("\n") + "\n");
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
    const body = await (await fetch(base + "/api/runs")).json();
    return { body, page: await drawPage(base, "#/runs") };
  } finally {
    child.kill("SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  }
}

test("runs: a cut list says how many runs there are", { timeout: 30_000 }, async () => {
  const { body, page } = await runsWith(205, 7866);
  assert.equal(body.runs.length, 200);
  assert.equal(body.runs[0].evidence, "run-205", "newest first");
  assert.equal(body.total, 205);
  assert.match(page, /Showing the newest 200 of 205 runs/);
});

test("runs: a full list carries no notice", { timeout: 30_000 }, async () => {
  const { page } = await runsWith(3, 7867);
  assert.match(page, /run-1/);
  assert.doesNotMatch(page, /Showing the newest/);
});
