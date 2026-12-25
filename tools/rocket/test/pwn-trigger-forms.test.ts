/** Every valid YAML spelling of a dangerous trigger must reach the pwn-request check. Imports the built dist. */
import { test } from "node:test";
import assert from "node:assert/strict";

import { detectPwnRequest } from "../dist/core/pwn-request.js";

const JOB = "jobs:\n  b:\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${{ github.event.pull_request.head.sha }}\n";

test("pwn-request: quoted, commented and flow-map triggers are all P0 with a head checkout", () => {
  const forms = [
    'on: ["pull_request_target"]\n',
    "on: 'pull_request_target'\n",
    'on:\n  "pull_request_target":\n    branches: [main]\n',
    "on:\n  - pull_request_target # needs the label\n",
    "on: {pull_request_target: {types: [opened]}}\n",
  ];
  for (const on of forms) {
    const findings = detectPwnRequest(on + JOB);
    assert.equal(findings.length, 1, `trigger missed in: ${on}`);
    assert.equal(findings[0].severity, "P0");
  }
});

test("pwn-request: a quoted event name in an if: condition is not a trigger", () => {
  const wf = "on:\n  pull_request:\n" + JOB + "      - if: github.event_name != 'pull_request_target'\n        run: echo ok\n";
  assert.equal(detectPwnRequest(wf).length, 0);
});
