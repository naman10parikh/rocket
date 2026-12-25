/**
 * A late answer must not draw over the view (or the question) the user has moved on to.
 * Zero-dep: a tiny stand-in for the few DOM calls web/app.js makes, and a fetch we answer by hand.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

class El {
  constructor() { this.kids = []; this.attrs = {}; this.className = ""; this.on = {}; }
  append(...k) { this.kids.push(...k); }
  replaceChildren(...k) { this.kids = k; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(type, fn) { this.on[type] = fn; }
  focus() {}
  get textContent() { return this.kids.map((k) => (k instanceof El ? k.textContent : String(k))).join(""); }
  find(ok) {
    if (ok(this)) return this;
    for (const k of this.kids) {
      const hit = k instanceof El ? k.find(ok) : null;
      if (hit) return hit;
    }
    return null;
  }
}

const body = new El();
const byId = (id) => body.find((e) => e.attrs.id === id);
let onHashChange;
const pending = new Map();
globalThis.Node = El;
globalThis.document = {
  body,
  createElement: () => new El(),
  createTextNode: (s) => s,
  querySelector: (sel) => byId(sel.slice(1)),
  querySelectorAll: () => [],
};
globalThis.window = { addEventListener: (_type, fn) => { onHashChange = fn; } };
globalThis.location = { hash: "#/evals" };
globalThis.fetch = (url) => new Promise((resolve) => pending.set(url, resolve));

async function answer(url, data) {
  assert.ok(pending.has(url), `expected a request for ${url}`);
  pending.get(url)({ ok: true, json: async () => data });
  await new Promise((r) => setTimeout(r, 20));
}

test("cockpit: late answers never replace what the user is looking at", async () => {
  await import("../app.js");
  // leave the eval view while its run is still going
  location.hash = "#/ask";
  onHashChange();
  const input = body.find((e) => e.attrs["aria-label"] === "ask the employee");
  assert.ok(input, "the ask box is drawn");
  await answer("/api/evals", { gate: "no-regression", baselineAt: null, byLevel: {}, passRate: 1, regressed: false, ciBlocking: true, tasks: [] });
  assert.ok(byId("view").find((e) => e === input), "the ask box is still there after the eval run ends");

  // ask twice; the first question answers last
  const ask = (q) => { input.value = q; input.on.keydown({ key: "Enter" }); };
  const hit = (context) => ({ hits: [{ rank: 1, path: "brain/OPINIONS.md", score: 1, context }] });
  ask("first");
  ask("second");
  await answer("/api/ask?q=second", hit("answer two"));
  await answer("/api/ask?q=first", hit("answer one"));
  assert.match(byId("ask-results").textContent, /answer two/);
  assert.doesNotMatch(byId("ask-results").textContent, /answer one/);
});
