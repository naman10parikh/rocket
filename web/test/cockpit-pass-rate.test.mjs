// The pass rate may be green only when every graded task passed (web/app.js viewEvals).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// app.js is a browser script with no exports: load it without its last line, mount(), which needs a page
const src = readFileSync(new URL("../app.js", import.meta.url), "utf8").replace(/\nmount\(\);\s*$/, "\n");

// the few page parts that viewEvals touches
class El {
  kids = [];
  className = "";
  append(...k) {
    this.kids.push(...k);
  }
  replaceChildren(...k) {
    this.kids = k;
  }
  setAttribute() {}
}

/** Draw the view for one passRate; return the first number box, which is the pass rate. */
async function passRateBox(passRate) {
  const view = new El();
  const data = { gate: "no-regression", baselineAt: "2026-06-12T04:38:50.385Z", byLevel: null, passRate, regressed: false, evalRan: passRate !== null, ciBlocking: passRate === 1, tasks: [] };
  const ctx = vm.createContext({
    Node: El,
    document: { querySelector: () => view, createElement: () => new El(), createTextNode: (s) => s },
    fetch: async () => ({ ok: true, json: async () => data }),
  });
  vm.runInContext(src, ctx);
  await ctx.viewEvals();
  const all = (n) => (n instanceof El ? [n, ...n.kids.flatMap(all)] : []);
  return all(view).find((n) => n.className.split(" ").includes("value"));
}

test("evals view: the pass rate is green only on a full pass", async () => {
  for (const [rate, text, cls] of [
    [1, "100%", "value ok"],
    [0.5, "50%", "value bad"],
    [0, "0%", "value bad"],
    [null, "—", "value"],
  ]) {
    const box = await passRateBox(rate);
    assert.equal(box.kids[0], text);
    assert.equal(box.className, cls, `pass rate ${text}`);
  }
});
