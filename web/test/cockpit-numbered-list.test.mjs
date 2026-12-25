// The brain reader must show a numbered list as a list (web/app.js renderMarkdown).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// app.js is a browser script with no exports: load it without its last line, mount(), which needs a page
const src = readFileSync(new URL("../app.js", import.meta.url), "utf8").replace(/\nmount\(\);\s*$/, "\n");
const ctx = vm.createContext({});
vm.runInContext(src, ctx);

test("reader: numbered lines become list items", () => {
  assert.equal(
    ctx.renderMarkdown("1. **Flag** first\n2. Then alias\n\nAfter"),
    '<ol start="1"><li><strong>Flag</strong> first</li><li>Then alias</li></ol><p>After</p>'
  );
});

test("reader: a numbered list right after a text line is not swallowed by it", () => {
  assert.equal(ctx.renderMarkdown("What happened:\n1. one\n2. two"), '<p>What happened:</p><ol start="1"><li>one</li><li>two</li></ol>');
});

test("reader: a list split by a sub-list keeps its numbers", () => {
  assert.equal(
    ctx.renderMarkdown("1. one\n   - sub\n2. two"),
    '<ol start="1"><li>one</li></ol><ul><li>sub</li></ul><ol start="2"><li>two</li></ol>'
  );
});

test("reader: a year at the start of a line is not a list", () => {
  assert.equal(ctx.renderMarkdown("Shipped in\n2026. It held."), "<p>Shipped in 2026. It held.</p>");
});
