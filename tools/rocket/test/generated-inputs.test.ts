/**
 * Rules that must hold for any input, each tried on 2,000 generated ones. The generator is seeded, so a run
 * repeats, and a rule that breaks prints its input. Imports the built dist, like core.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";

import { gate } from "../../../eval/dist/gate.js";
import { classifyMigration } from "../dist/core/expand-contract.js";
import { detectPwnRequest } from "../dist/core/pwn-request.js";
import { refLint } from "../dist/core/ref-lint.js";

const RUNS = 2000;

let state = 166;
/** A number from 0 up to 1 (mulberry32). */
function rand(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}
const int = (n: number): number => Math.floor(rand() * n);
const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)];
const upTo = <T>(n: number, make: () => T): T[] => Array.from({ length: int(n + 1) }, make);

// ── eval-gate ──
const NOT_SCORES = ["1", "0", "0.9", "", "１", "💥", null, undefined, NaN, Infinity, -0.1, -1, 1.01, 45, 1e308, [1], {}];
const isScore = (v: unknown): boolean => typeof v === "boolean" || (typeof v === "number" && v >= 0 && v <= 1);
const mean = (xs: readonly unknown[]): number => xs.reduce<number>((sum, x) => sum + Number(x), 0) / xs.length;

function scoreMap(): Record<string, unknown> {
  const odd = pick([0, 0, 0.2, 1]); // how often a value is not a score
  const score = (): unknown => (rand() < odd ? pick(NOT_SCORES) : pick([1, 1, 1, 0, 0.5, rand(), true, false]));
  return Object.fromEntries(upTo(12, () => [pick(["G", "задача ", "任务", "💥", "x".repeat(300)]) + int(99), score()]));
}
/** The gate's answer. An error is no verdict, so it is not a pass. */
function passes(baseline: unknown, candidate: unknown, floor: number): boolean {
  try {
    return gate(baseline, candidate, floor).pass;
  } catch {
    return false;
  }
}

test("eval-gate: only scores from 0 to 1, in both files, whose mean reaches the floor can pass", () => {
  for (let run = 0; run < RUNS; run++) {
    const [baseline, candidate, floor] = [scoreMap(), scoreMap(), pick([0, 0.5, 0.8, 1])];
    const input = (): string => inspect({ baseline, candidate, floor });
    const [was, now] = [Object.values(baseline), Object.values(candidate)];
    const complete = Object.keys(baseline).every((id) => id in candidate);
    const gradable = was.length > 0 && now.length > 0 && complete && [...was, ...now].every(isScore);
    if (passes(baseline, candidate, floor) && !(gradable && mean(now) >= floor)) assert.fail(`must not pass: ${input()}`);
    if (was.length > 0 && was.every(isScore) && passes(baseline, baseline, floor) !== mean(was) >= floor) assert.fail(`an unchanged run: ${input()}`);
  }
});

// ── migrate-plan ── (~ is a gap that may be a new line; an addition stays on one line, a destructive change need not)
const gap = (): string => pick([" ", "  ", "\t", "\n", "\r\n    "]);
const name = (): string => pick(["email", "type", "change_note", "drop_reason", '"first name"', '"имя"', "名前", '"💥"', "x".repeat(300)]);
const addition = (): string => `ADD COLUMN ${name()} ${pick(["text", "numeric(10, 2) NULL", "int NOT NULL DEFAULT 0", "text DEFAULT 'a' NOT NULL"])}`;
/** A clause the docs call destructive: a drop, a rename, a changed column, a new NOT NULL column with no default. */
const breaking = (): string =>
  pick([
    ...["DROP", "DROP COLUMN", "DROP COLUMN IF EXISTS", "DROP CONSTRAINT", "RENAME TO", "RENAME AS"].map((verb) => `${verb} ${name()}`),
    ...["RENAME", "RENAME COLUMN"].map((verb) => `${verb} ${name()} TO ${name()}`),
    ...["TYPE int", "SET DATA TYPE int", "SET NOT NULL"].map((what) => `${pick(["ALTER", "ALTER COLUMN"])} ${name()} ${what}`),
    ...["MODIFY", "MODIFY COLUMN", "CHANGE a"].map((verb) => `${verb} ${name()} int`),
    ...["ADD", "ADD COLUMN"].map((verb) => `${verb} ${name()} int NOT NULL`),
  ]).replaceAll(" ", gap);

function alterTable(clause: string): string {
  const clauses = upTo(3, addition);
  clauses.splice(int(clauses.length + 1), 0, clause);
  return `ALTER TABLE ${pick(["t", "app.users", "IF EXISTS t", '"User"', "`my table`"])} ${clauses.join(",~")}`;
}
const safe = (): string =>
  pick([alterTable(addition()), `CREATE TABLE ${name()} (id int NOT NULL,~${name()} text)`, `CREATE INDEX i ON t (${name()})`, "\n-- then drop the old one\n"]);
const loose = (): string => pick([`DROP TABLE ${name()}`, `ALTER TABLE t RENAME TO ${name()}`, `RENAME TABLE t TO ${name()}`]).replaceAll(" ", gap);

test("migrate-plan: a destructive change is refused wherever it stands and however it is written; additions are not", () => {
  for (let run = 0; run < RUNS; run++) {
    const destructive = run % 2 === 0;
    const statement = destructive ? pick([alterTable(breaking()), loose()]) : alterTable(addition());
    const text = [...upTo(2, safe), statement, ...upTo(2, safe)].join(";~").replaceAll("~", gap) + pick(["", ";"]);
    const diff = pick([text, text.toLowerCase(), text.toUpperCase()]);
    const r = classifyMigration(diff);
    assert.equal(r.refusal !== null, destructive, `${destructive ? "must refuse" : "must not refuse"}: ${JSON.stringify(diff)}`);
    assert.equal(r.reversibleWithinDeploy, !destructive, JSON.stringify(diff));
  }
});

// ── audit ──
const hex = (n: number): string => Array.from({ length: n }, () => pick([..."0123456789abcdef"])).join("");
const action = (): string => `${pick(["actions/checkout", "tj-actions/x", "Org/re.po_1/.github/workflows/a.yml"])}@${pick(["v4", "main", "release/1.x", "тег", "v1💥", "v".repeat(300), hex(7), hex(39), hex(41), hex(40), hex(40), hex(40)])}`;
const STEPS = ["- uses: @", "-   uses:   '@'   # v4", '- name: a\n  uses: "@"', '- "uses": @', "- 'uses' : @", "- uses : @", "- { uses: @ }", "- {name: a, uses: '@', with: {b: c}}", "- [{uses: @}, {\"uses\": \"@\"}]", "- uses:\n    @", "- name: a\n  uses: >-\n    '@'", "- uses: # the setup step\n\n    @", "- { uses:\n    @ }"];
const NOISE = ["", "# - uses: old/x@v1", "# - uses:\n#     old/x@v1", "# [{uses: old/x@v1}]", "- uses: ./local", "- uses: docker://alpine:3", "- run: echo uses", "- name: it uses nothing"];

test("audit: every action is found and is pinned only by a full commit SHA, however YAML spells the step", () => {
  for (let run = 0; run < RUNS; run++) {
    const [lines, expected]: [string[], unknown[]] = [[], []];
    for (const step of upTo(8, () => pick([...STEPS, ...NOISE]))) {
      const line = lines.length + step.split("\n").length;
      const found: string[] = [];
      lines.push(...(NOISE.includes(step) ? step : step.replaceAll("@", () => (found.push(action()), found[found.length - 1]))).split("\n"));
      expected.push(...found.map((raw) => ({ raw, pinned: /@[0-9a-f]{40}$/.test(raw), line })));
    }
    const text = lines.join(pick(["\n", "\r\n"]));
    const r = refLint(text);
    assert.deepEqual(r.refs.map(({ raw, pinned, line }) => ({ raw, pinned, line })), expected, JSON.stringify(text));
  }
});

// ── migrate-plan on a Prisma diff ──
const SCALARS = ["String", "Int", "BigInt", "Float", "Decimal", "Boolean", "DateTime", "Json", "Bytes"];
const FILLED = ['@default("a")', "@default(now())", "@db.VarChar(20) @default(\"a\")", '@map("n") @default(0)'];

test("migrate-plan: a new Prisma field that existing rows cannot fill is refused; an optional, list or default field is not", () => {
  for (let run = 0; run < RUNS; run++) {
    const field = (type: string, rest: string): string => `+${pick(["  ", " ", "\t"])}${pick(["name", "type", "String", "default", "x".repeat(300)])}${pick([" ", "   ", "\t"])}${type}${rest}`;
    const fine = (): string => pick([field(pick(SCALARS), pick(["?", "[]", "? @unique"])), field(pick(SCALARS), ` ${pick(FILLED)}`), field("Post", "[]")]);
    const required = run % 2 === 0;
    const last = required ? field(pick(SCALARS), pick(["", " @unique", ' @map("n")', " @db.Text", " @updatedAt", " // has no default", " // @default(1) later"])) : fine();
    const diff = [...upTo(3, fine), last, ...upTo(3, fine)].join(pick(["\n", "\r\n"]));
    assert.equal(classifyMigration(diff).refusal !== null, required, JSON.stringify(diff));
  }
});

// ── pwn-request ──
const TRIGGERS = ["pull_request_target", "workflow_run", "issue_comment", "discussion_comment"];
const ON = ["on: @", "on:\n  @:", "on: [push, @]", "on:\n  - push\n  - '@'", 'on: {"@": {types: [created]}}', "'on':\n  @: # note\n    types: [created]", "on:\n  push:\n  @: {}"];
const NUMBER = ["github.event.number", "github.event.issue.number", "github.event.pull_request.number"];
/** Steps that fetch the code of a pull request, as the GitHub docs and common workflows write them. */
const takesHead = (): string => {
  const n = `\${{ ${pick(NUMBER)} }}`;
  const expression = pick(["pull_request.head.sha", "pull_request.head.ref", "pull_request.merge_commit_sha", "workflow_run.head_sha", "workflow_run.head_branch", "workflow_run.head_commit.id"]);
  const ref = pick([`\${{ github.event.${expression} }}`, `\${{github.event.${expression}}}`, `\${{ github.event.${expression} || github.sha }}`, "\${{ github.head_ref }}", `refs/pull/${n}/${pick(["head", "merge"])}`]);
  return pick([
    `uses: actions/checkout@v5\n        with:\n          ref: ${pick([ref, `"${ref}"`, `>-\n            ${ref}`, `\n            ${ref}`])}`,
    `uses: actions/checkout@v5\n        with: { ref: "${ref}" }`,
    "uses: actions/checkout@v5\n        with:\n          repository: ${{ github.event.pull_request.head.repo.full_name }}",
    `run: gh pr checkout ${n}`,
    `run: git fetch origin ${pick(["", "+refs/"])}pull/${n}/${pick(["head", "merge"])}${pick(["", ":pr"])} && git checkout FETCH_HEAD`,
  ]);
};
const HARMLESS = ["uses: actions/checkout@v5", "run: echo ok", "if: github.event.workflow_run.head_branch == 'main'\n        run: echo ok", "run: echo https://github.com/o/r/pull/7"];

test("audit: a trigger that holds the secrets is always reported, and it is P0 exactly when a step takes the code of the pull request", () => {
  for (let run = 0; run < RUNS; run++) {
    const trigger = pick(TRIGGERS);
    const steps = upTo(3, () => pick(HARMLESS));
    const dangerous = run % 2 === 0;
    if (dangerous) steps.splice(int(steps.length + 1), 0, takesHead());
    const text = [pick(ON).replace("@", trigger), "jobs:", "  b:", "    steps:", ...steps.map((s) => `      - ${s}`)].join("\n").replaceAll("\n", pick(["\n", "\r\n"]));
    assert.deepEqual(detectPwnRequest(text).map((f) => [f.trigger, f.severity]), [[trigger, dangerous ? "P0" : "P1"]], text);
  }
});
