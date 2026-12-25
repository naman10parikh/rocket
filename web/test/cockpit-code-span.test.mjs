// The brain reader must show text inside backticks exactly as written (web/app.js renderMarkdown).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// app.js is a browser script with no exports: load it without its last line, mount(), which needs a page
const src = readFileSync(new URL("../app.js", import.meta.url), "utf8").replace(/\nmount\(\);\s*$/, "\n");
const ctx = vm.createContext({});
vm.runInContext(src, ctx);

test("reader: stars inside backticks are not read as bold", () => {
  assert.equal(
    ctx.renderMarkdown("`./**` **matches nothing**, `a`"),
    "<p><code>./**</code> <strong>matches nothing</strong>, <code>a</code></p>"
  );
});

test("reader: links inside backticks stay plain text", () => {
  assert.equal(
    ctx.renderMarkdown("`[[A]]` and `[x](https://example.test)`", [{ target: "A", exists: true }]),
    "<p><code>[[A]]</code> and <code>[x](https://example.test)</code></p>"
  );
});

test("reader: code inside bold still works and stays escaped", () => {
  assert.equal(ctx.renderMarkdown("**use `<b>` here**"), "<p><strong>use <code>&lt;b&gt;</code> here</strong></p>");
});
