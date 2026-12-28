/**
 * expand-contract — classify a schema diff → reversible-within-deploy? + the 3-phase plan + the refusal
 * (B2 core check #5; the migrate-plan engine; OP-7 / brain/KNOWN-PITFALLS.md P23 / Sc.5.2).
 *
 * THE migration rule rocket refuses to bend (brain/OPINIONS.md OP-7): every migration must be reversible
 * WITHIN one deploy. Code rollback != schema rollback — "the promise of instant rollback becomes hollow
 * when your DB has evolved beyond what the blue environment can handle." A DROP/RENAME shipped in the SAME
 * deploy as code depending on the new shape is un-rollback-able BY CONSTRUCTION. The fix is always:
 *   1. EXPAND   — add the new alongside the old (rename = ADD new, keep old).
 *   2. DEPLOY   — new code writes BOTH; reads tolerate both.
 *   3. CONTRACT — drop the old in a SEPARATE later deploy, >=24-72h after the new shape is proven stable.
 *
 * This is `rocket migrate-plan`'s engine. Per RQ10 migrate-plan PLANS only (acorn owns the schema); it
 * never mutates a DB. Pure + table-driven + no network — classify the change kind, emit the plan, and
 * REFUSE (not silently allow) a destructive change coupled with dependent code in one deploy.
 */

/** The kinds of schema change rocket classifies. Additive ones are reversible-within-deploy; destructive aren't (alone). */
export type ChangeKind =
  | "add-column"
  | "add-table"
  | "add-index"
  | "add-required-column"
  | "drop-column"
  | "drop-table"
  | "rename-column"
  | "rename-table"
  | "alter-type"
  | "delete-rows"
  | "unknown";

/** A single classified change in the diff. */
export interface ClassifiedChange {
  readonly kind: ChangeKind;
  /** true when this change is safe to ship in a single deploy (additive, non-breaking). */
  readonly additive: boolean;
  /** true when this change is destructive (drop/rename/narrowing alter) and needs the expand-contract split. */
  readonly destructive: boolean;
  /** the raw diff line that produced this classification (for the finding). */
  readonly raw: string;
}

/** One phase of the expand-contract plan. */
export interface MigrationPhase {
  readonly phase: "expand" | "deploy" | "contract";
  readonly when: string;
  readonly action: string;
}

/** The full migrate-plan verdict. */
export interface ExpandContractResult {
  readonly changes: readonly ClassifiedChange[];
  /** true only when EVERY change is additive — the whole diff is rollback-able within one deploy. */
  readonly reversibleWithinDeploy: boolean;
  /** the ordered expand-contract plan (always 3 phases when destructive changes exist; 1 when purely additive). */
  readonly phases: readonly MigrationPhase[];
  /**
   * set when rocket REFUSES: a destructive change is present and (by default) must not ship coupled
   * with dependent code in one deploy. `null` when the diff is purely additive (no refusal needed).
   */
  readonly refusal: string | null;
  readonly reason: string;
}

// Table-driven classifier: ordered [regex, kind, additive, destructive]. First match per line wins.
// Tolerant of SQL and Prisma-style diff text; case-insensitive.
const RULES: ReadonlyArray<readonly [RegExp, ChangeKind, boolean, boolean]> = [
  [/\bdrop\s+table\b/i, "drop-table", false, true],
  [/\bdrop\s+(column\b|constraint\b)|\bdrop\s+(if\s+exists\s+)?["`]?\w+["`]?(\s+(cascade|restrict))?\s*(,|;|$)/i, "drop-column", false, true],
  [/\brename\s+table\b|\balter\s+table\s+\S+\s+rename\s+to\b/i, "rename-table", false, true],
  [/\brename\s+(column\b)|\brename\s+\w+\s+to\b/i, "rename-column", false, true],
  // `ALTER b TYPE`, not any ALTER with the word on its line: `ADD COLUMN type text` is an addition.
  [/\balter\s+(column\b|type\b|(?!table\b)\S+\s+(set\s+data\s+)?type\b)|\b::\s*\w+/i, "alter-type", false, true],
  // TRUNCATE or DELETE as a statement (not `ON DELETE CASCADE`): the old code comes back, the rows do not.
  [/(?:^|;\s*)\+?(?:truncate|delete(?!\s+(?:cascade|restrict|set|no)\b))\b|\bdelete\s+from\b/i, "delete-rows", false, true],
  // any other DROP or RENAME, a column's ALTER, or MySQL's MODIFY/CHANGE: an ADD or CREATE beside it must not hide it.
  [/\bdrop\s+\S|\brename\s+\S|\balter\b[^;]*\balter\s+(?!table\b)\S|\balter\s+table\s+(?:if\s+exists\s+)?(?:`[^`]+`\s+|\S+\s+|.*,\s*)(?:modify|change)\s/i, "unknown", false, true],
  // NOT NULL with nothing to fill it: fails on a table with rows, and old code's inserts break. Read per column clause.
  [/\badd\s+(?:\([^)]*\)|(?!\b(?:default|generated|identity|auto_increment|(?:big|small)?serial)\b)[^,;(])*?\bnot\s+null\b(?!(?:\([^)]*\)|[^,;(])*\b(?:default|generated|identity|auto_increment)\b)/i, "add-required-column", false, true],
  // the same in a Prisma diff: a field with no `?`, no `[]` and no @default (one in a comment does not count).
  [/^\+\s+\w+\s+(?:String|Int|BigInt|Float|Decimal|Boolean|DateTime|Json|Bytes)\b(?![?[])(?!(?:(?!\/\/).)*@default\b)/, "add-required-column", false, true],
  [/\bcreate\s+table\b|\+\s*model\s+\w+/i, "add-table", true, false],
  [/\bcreate\s+(unique\s+)?index\b/i, "add-index", true, false],
  [/\badd\s+column\b|\badd\s+\w+\s+\w+|\+\s+\w+\s+\w+/i, "add-column", true, false],
];

/** Classify one diff line into a ChangeKind. Destructive verbs are tested before additive ones. */
function classifyLine(line: string): ClassifiedChange | null {
  const raw = line.trim();
  if (raw.length === 0 || raw.startsWith("--") || raw.startsWith("#")) return null;
  for (const [re, kind, additive, destructive] of RULES) {
    // a removed diff line (`-CREATE TABLE ...`) takes something away, so it can never count as additive.
    if (re.test(raw) && !(additive && raw.startsWith("-"))) return { kind, additive, destructive, raw };
  }
  // a non-empty, non-comment diff line we couldn't classify — treat as unknown/destructive-until-proven
  // (fail safe: an unclassifiable schema change is NOT assumed reversible).
  if (/^[+-]/.test(raw) || /\b(alter|create|drop|add|rename)\b/i.test(raw)) {
    return { kind: "unknown", additive: false, destructive: true, raw };
  }
  return null;
}

/**
 * Classify a schema diff and emit the expand-contract plan + refusal.
 * @param diff the schema diff text (SQL migration, Prisma diff, etc.).
 * @param dependentCodeInSameDeploy whether the SAME deploy ships code depending on the new shape
 *   (default true — the dangerous assumption rocket guards against; OP-7). When true + destructive,
 *   rocket REFUSES.
 */
export function classifyMigration(
  diff: string,
  dependentCodeInSameDeploy = true,
): ExpandContractResult {
  const changes: ClassifiedChange[] = [];
  const lines = diff.split(/\r?\n/).filter((line) => !/^\s*(--|#)/.test(line));
  for (const line of lines) {
    const c = classifyLine(line);
    if (c) changes.push(c);
  }
  // A line is not always a whole change: a new column's NOT NULL can stand on the next line, and a second statement can
  // follow an addition on the same line. So before the diff counts as additive, read each whole statement too.
  if (!changes.some((c) => c.destructive)) {
    // a statement ends at a semicolon, or before a line that starts with ALTER TABLE or GO (a line that starts with ALTER alone can be a clause)
    for (const statement of lines.join("\n").split(/;|\n(?=[ \t]*(?:alter\s+table|go)\b)/i)) {
      const c = classifyLine(statement.replace(/\s+/g, " "));
      if (c?.destructive) changes.push(c);
    }
  }

  const hasDestructive = changes.some((c) => c.destructive);
  const reversibleWithinDeploy = changes.length > 0 && !hasDestructive;

  if (!hasDestructive) {
    // Purely additive (or empty) → one deploy is fine; rollback stays possible by construction.
    const phases: MigrationPhase[] = [
      {
        phase: "expand",
        when: "this deploy",
        action:
          "additive only (add columns/tables/indexes alongside existing) — backward-compatible, rollback-able within this single deploy. No contract phase needed.",
      },
    ];
    return {
      changes,
      reversibleWithinDeploy,
      phases,
      refusal: null,
      reason:
        changes.length === 0
          ? "no schema changes detected in the diff."
          : `additive-only migration (${changes.map((c) => c.kind).join(", ")}) — reversible within one deploy. Ship it.`,
    };
  }

  // Destructive present → the mandatory 3-phase split. Rollback is only possible if you DON'T collapse it.
  const destructiveKinds = changes.filter((c) => c.destructive).map((c) => c.kind);
  const phases: MigrationPhase[] = [
    {
      phase: "expand",
      when: "deploy N",
      action:
        "add the new schema ALONGSIDE the old (a rename = ADD the new column/table, keep the old). A new NOT NULL column with no default goes in as nullable first. Backfill if needed. NOTHING is dropped here.",
    },
    {
      phase: "deploy",
      when: "deploy N (same release)",
      action:
        "ship code that writes BOTH old and new, and reads tolerantly. Prove stable in prod. This deploy is fully rollback-able (old shape still exists).",
    },
    {
      phase: "contract",
      when: "deploy N+1, >=24-72h after N is proven stable",
      action: `drop the old schema, or set the backfilled column to NOT NULL (${destructiveKinds.join(", ")}), in a SEPARATE later deploy. Only now is the destructive change applied — and only because the new shape has been stable long enough that you won't need to roll back past it.`,
    },
  ];

  const refusal = dependentCodeInSameDeploy
    ? `REFUSED: this diff is destructive (${destructiveKinds.join(", ")}) and would ship coupled with dependent code in ONE deploy — un-rollback-able by construction (code rollback != schema rollback). Split into the 3 phases above; the destructive contract phase is a separate deploy >=24-72h after the expand+deploy is proven stable. (rocket migrate-plan PLANS only — acorn owns the schema; this is the ordering/safety, not the execution.)`
    : null;

  return {
    changes,
    reversibleWithinDeploy,
    phases,
    refusal,
    reason: `destructive migration (${destructiveKinds.join(", ")}) — NOT reversible within one deploy. Requires the expand-contract 3-phase split; the destructive change is a separate later deploy (OP-7 / P23).`,
  };
}
