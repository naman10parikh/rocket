/** workflow_run and comment triggers name the PR head in their own way; each form is a P0. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { detectPwnRequest } from "../dist/core/pwn-request.js";

const checkout = (ref: string): string => `jobs:\n  b:\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${ref}\n`;

test("pwn-request: the head forms of workflow_run and issue_comment are P0", () => {
  const workflows = [
    "on:\n  workflow_run:\n    workflows: [ci]\n" + checkout("${{ github.event.workflow_run.head_sha }}"),
    "on:\n  workflow_run:\n    workflows: [ci]\n" + checkout("${{ github.event.workflow_run.head_branch }}"),
    "on:\n  issue_comment:\n" + checkout("refs/pull/${{ github.event.issue.number }}/head"),
    "on:\n  issue_comment:\njobs:\n  b:\n    steps:\n      - run: gh pr checkout ${{ github.event.issue.number }}\n",
  ];
  for (const wf of workflows) {
    const findings = detectPwnRequest(wf);
    assert.equal(findings.length, 1, wf);
    assert.equal(findings[0].severity, "P0", wf);
  }
});

test("pwn-request: a head_branch guard without a head checkout stays P1", () => {
  const wf = "on:\n  workflow_run:\n    workflows: [ci]\njobs:\n  b:\n    if: github.event.workflow_run.head_branch == 'main'\n    steps:\n      - run: echo ok\n";
  assert.equal(detectPwnRequest(wf)[0].severity, "P1");
});
