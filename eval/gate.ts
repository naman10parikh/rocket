/**
 * eval/gate.ts — the dual-threshold eval gate (E1d; HOUSE LAW 2 made executable).
 *
 *   node eval/dist/gate.js --seed-baseline       # run the deterministic golden tasks once, COMMIT eval/baseline.json
 *   node eval/dist/gate.js --baseline eval/baseline.json --candidate <scores.json>   # gate: floor + Welch's-t
 *
 * The single most important eval rule the field converges on (brain/OPINIONS.md HOUSE LAW 2 / P29):
 * gate on a DUAL THRESHOLD — an **absolute floor** (catch catastrophic drops) AND a **Welch's t-test delta**
 * vs a rolling baseline (catch slow drift). A frozen absolute floor alone is "the theater rocket's own brain
 * condemns" — slow regressions slip under the floor for months. This module owns BOTH: the floor compare
 * AND the Welch's two-sample t-test math (pure, no scipy). `rocket eval-gate` (the CLI verb) delegates here.
 *
 * The baseline chicken-and-egg (the reason this is one item): Welch's-t needs `eval/baseline.json` to exist
 * BEFORE a regression test can run, and THIS module seeds it. `--seed-baseline` runs the deterministic
 * golden tasks once on a clean pass and writes the committed rolling baseline (the seed every later run +
 * E5's RSI regression step reads — NOT a first-run bootstrap that's absent in CI).
 *
 * Zero-dep; compiled by eval/tsconfig.json to eval/dist/gate.js (the repo is "type":"module", so the
 * emitted .js is ESM and runs under node directly).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url)); // eval/dist
const EVAL_DIR = join(HERE, ".."); // eval/
const REPO_ROOT = join(EVAL_DIR, "..");

/** A scores map: golden-task id → score in [0,1] (1.0 = pass, 0.0 = fail for binary tasks). */
export type Scores = Record<string, number>;

/** The committed rolling baseline file shape. */
export interface Baseline {
  readonly seededAt: string;
  readonly gate: string;
  readonly scores: Scores;
  /** optional history of prior runs' aggregate scores (for the rolling Welch's-t sample). */
  readonly history?: readonly number[];
}

/** The gate verdict. */
export interface GateResult {
  readonly pass: boolean;
  /** the absolute-floor check: did the candidate's mean clear the floor? */
  readonly floorPass: boolean;
  /** the regression check: is the candidate NOT significantly below baseline (Welch's-t)? */
  readonly noRegression: boolean;
  readonly candidateMean: number;
  readonly baselineMean: number;
  /** the Welch's t statistic + a coarse one-sided significance verdict. */
  readonly tStatistic: number;
  readonly significantDrop: boolean;
  readonly reasons: readonly string[];
}

/** mean of a sample. */
function mean(xs: readonly number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** sample variance (n-1 denominator — the unbiased estimator Welch's-t uses). */
function variance(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1);
}

/**
 * Welch's two-sample t-test (unequal variances). Returns the t statistic for H0: means equal.
 * We care about a one-sided drop (candidate < baseline) → a sufficiently negative t means a significant
 * regression. With small samples we use a conservative |t| > 2 threshold (~95% two-sided for df≳5) as the
 * "significant" line — the point is to catch a real downward shift, not to publish a p-value.
 */
export function welchsTTest(baseline: readonly number[], candidate: readonly number[]): number {
  const n1 = baseline.length;
  const n2 = candidate.length;
  if (n1 < 2 || n2 < 2) return 0; // not enough data to claim a significant difference
  const v1 = variance(baseline);
  const v2 = variance(candidate);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  if (se === 0) {
    // zero pooled variance: identical-variance samples; decide by the raw mean delta.
    return mean(candidate) < mean(baseline) ? -99 : 0;
  }
  // t = (mean2 - mean1) / SE  → negative when the candidate dropped.
  return (mean(candidate) - mean(baseline)) / se;
}

/**
 * Refuse scores the gate cannot grade. A score is a number from 0 to 1 (true and false count as 1 and 0), but a scores
 * file is unchecked JSON: added up as they are, "0", 45 or null can clear the floor or hide a drop.
 */
function checkScores(name: string, scores: Readonly<Record<string, unknown>>): void {
  const entries = Object.entries(scores ?? {});
  if (entries.length === 0) throw new Error(`the ${name} holds no scores.`);
  for (const [id, s] of entries) {
    if (typeof s === "boolean" || (typeof s === "number" && s >= 0 && s <= 1)) continue;
    throw new Error(`the ${name} score for ${id} is ${JSON.stringify(s)}, not a number from 0 to 1.`);
  }
}

/**
 * The gate: PASS iff the candidate clears the absolute floor AND shows no significant regression vs baseline.
 * Throws when a file holds no scores, a value that is not a score, or a candidate that lacks a task of the baseline:
 * that is no verdict, never a PASS.
 * @param baselineScores the committed rolling baseline (per-task scores).
 * @param candidateScores the new run's per-task scores.
 * @param floor the absolute floor (default 0.8) — a mean below this is a catastrophic drop, FAIL.
 */
export function gate(baselineScores: Scores, candidateScores: Scores, floor = 0.8): GateResult {
  checkScores("baseline", baselineScores);
  checkScores("candidate", candidateScores);
  // A task that crashed leaves no score at all, and the mean of the others would hide it.
  const missing = Object.keys(baselineScores).filter((id) => !Object.hasOwn(candidateScores, id));
  if (missing.length > 0) throw new Error(`the candidate has no score for ${missing.join(", ")}.`);
  const baseVals = Object.values(baselineScores);
  const candVals = Object.values(candidateScores);
  const candidateMean = mean(candVals);
  const baselineMean = mean(baseVals);

  // 1) absolute floor — catch catastrophic drops.
  const floorPass = candidateMean >= floor;

  // 2) Welch's-t delta vs baseline — catch slow drift even when the floor is cleared.
  const t = welchsTTest(baseVals, candVals);
  const significantDrop = t <= -2; // a meaningfully negative t = the candidate is significantly BELOW baseline
  const noRegression = !significantDrop;

  const reasons: string[] = [];
  if (!floorPass) reasons.push(`absolute floor: candidate mean ${candidateMean.toFixed(3)} < floor ${floor} (catastrophic drop).`);
  if (significantDrop) reasons.push(`regression: Welch's t=${t.toFixed(2)} ≤ -2 — candidate significantly below the rolling baseline (mean ${candidateMean.toFixed(3)} vs ${baselineMean.toFixed(3)}). Block on regression, not just the floor (HOUSE LAW 2).`);
  if (reasons.length === 0) reasons.push(`PASS: floor cleared (${candidateMean.toFixed(3)} ≥ ${floor}) AND no significant regression (Welch's t=${t.toFixed(2)}).`);

  return { pass: floorPass && noRegression, floorPass, noRegression, candidateMean, baselineMean, tStatistic: t, significantDrop, reasons };
}

/** Read a baseline file. */
export function readBaseline(path: string): Baseline {
  return JSON.parse(readFileSync(path, "utf8")) as Baseline;
}

/**
 * Seed the committed baseline: run the deterministic golden tasks once (via eval/run.mjs --seed-baseline)
 * and confirm eval/baseline.json was written. Returns the seeded scores.
 */
export function seedBaseline(): Baseline {
  const r = spawnSync("node", [join(EVAL_DIR, "run.mjs"), "--seed-baseline", "--json"], { cwd: REPO_ROOT, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`seed run failed: ${(r.stderr || r.stdout || "").slice(0, 400)}`);
  const path = join(EVAL_DIR, "baseline.json");
  if (!existsSync(path)) throw new Error("seed-baseline did not write eval/baseline.json");
  return readBaseline(path);
}

// ── CLI (run directly) ────────────────────────────────────────────────────────
const invokedDirectly = process.argv[1] && process.argv[1].endsWith("gate.js");
if (invokedDirectly) {
  const argv = process.argv.slice(2);
  const has = (f: string): boolean => argv.includes(f);
  const val = (f: string): string | undefined => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };

  if (has("--seed-baseline")) {
    const b = seedBaseline();
    process.stdout.write(`seeded eval/baseline.json (${Object.keys(b.scores).length} task scores).\n`);
    process.exit(0);
  }

  const baselinePath = val("--baseline") ?? join(EVAL_DIR, "baseline.json");
  const candidatePath = val("--candidate");
  if (!existsSync(baselinePath)) {
    process.stderr.write(`gate: no baseline at ${baselinePath} — run \`--seed-baseline\` first.\n`);
    process.exit(2);
  }
  const baseline = readBaseline(baselinePath);
  // candidate: an explicit scores file, else re-run the deterministic golden tasks now as the candidate.
  let candidateScores: Scores;
  if (candidatePath) {
    const raw = JSON.parse(readFileSync(candidatePath, "utf8")) as Baseline | Scores;
    candidateScores = (raw as Baseline).scores ?? (raw as Scores);
  } else {
    const r = spawnSync("node", [join(EVAL_DIR, "run.mjs"), "--json"], { cwd: REPO_ROOT, encoding: "utf8" });
    // A run that crashed prints nothing. That is no verdict, never an all-pass candidate.
    if (!r.stdout) {
      process.stderr.write(`gate: the golden-task run gave no result: ${(r.stderr || r.error?.message || "").slice(0, 400)}\n`);
      process.exit(2);
    }
    // build a candidate scores map from the live run (pass→1, fail→0).
    const out = JSON.parse(r.stdout) as { failures?: Array<{ id?: string }> };
    candidateScores = {};
    for (const id of Object.keys(baseline.scores)) candidateScores[id] = 1.0;
    for (const f of out.failures ?? []) if (f.id) candidateScores[f.id] = 0.0;
  }

  const floor = val("--floor") ? Number(val("--floor")) : 0.8;
  let result: GateResult;
  try {
    result = gate(baseline.scores, candidateScores, floor);
  } catch (err) {
    process.stderr.write(`gate: ${(err as Error).message}\n`);
    process.exit(2);
  }
  const json = has("--json");
  if (json) process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  else {
    process.stdout.write(`[eval-gate] ${result.pass ? "PASS" : "FAIL"} — floorPass=${result.floorPass} noRegression=${result.noRegression} (Welch's t=${result.tStatistic.toFixed(2)}, floor ${floor})\n`);
    for (const why of result.reasons) process.stdout.write(`  ↳ ${why}\n`);
  }
  process.exit(result.pass ? 0 : 1);
}
