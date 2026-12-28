/**
 * ref-lint — flag non-SHA `uses:` action refs (B2 core check #1; the L1 eval primitive for G1).
 *
 * The mutable-tag class (brain/KNOWN-PITFALLS.md P0): `uses: org/action@v1` resolves the tag to a
 * commit AT RUNTIME — a tag is a mutable git ref a maintainer (or attacker) can force-push. A full
 * 40-hex SHA is immutable. Behind tj-actions (CVE-2025-30066), Trivy→LiteLLM, TanStack's third link.
 *
 * Pure + table-driven + no network. Detection only — the fix it proposes (SHA-pin) is emitted by the
 * audit verb / workflow-audit skill, not here. Necessary-but-not-sufficient: this closes the
 * mutable-tag hole, NOT the transitive-dependency hole (see audit's transitive note + P2).
 */

/** A single `uses:` reference found in a workflow, with its pin verdict. */
export interface UsesRef {
  /** the raw value after `uses:` — e.g. "actions/checkout@v4" or "org/a@<sha>". */
  readonly raw: string;
  /** the action path before `@` — e.g. "actions/checkout". */
  readonly action: string;
  /** the ref after `@` (tag/branch/sha), or null if no `@` (local/docker ref). */
  readonly ref: string | null;
  /** true when `ref` is a full 40-char commit SHA (the only safe pin). */
  readonly pinned: boolean;
  /**
   * true when the action is GitHub-owned first-party (`actions/*` or `github/*`) — the lower-risk class.
   * OP-9 treats "first-party-or-vendored" as the trusted tier; every named 2026 mutable-tag exploit
   * (tj-actions, reviewdog, Trivy) was a THIRD-party action. A non-SHA first-party ref is still worth
   * pinning for max hardening, but it is not the P0 attack surface a non-SHA third-party ref is — so the
   * audit verb grades it P1, not P0, to keep the genuine third-party P0 from being buried.
   */
  readonly firstParty: boolean;
  /** the source line number (1-based) for the finding. */
  readonly line: number;
}

/** Result of linting a workflow's `uses:` lines. */
export interface RefLintResult {
  readonly refs: readonly UsesRef[];
  /** the unpinned (non-SHA) refs — the P0 findings. */
  readonly unpinned: readonly UsesRef[];
  /** true when every `uses:` ref is SHA-pinned (or there are none). */
  readonly allPinned: boolean;
}

const FULL_SHA = /^[0-9a-f]{40}$/;
// `uses:` capturing the value, tolerant of quotes and inline comments. YAML also allows quotes around the key, a space
// before the colon, and the key inside a `{ }` map, so one line can hold several.
const USES = /(?:^\s*(?:-\s*)?|[{,]\s*)(['"]?)uses\1\s*:\s*['"]?([^'"#\s,}\]]+)/g;
// `uses:` with nothing after it but a comment or a block mark (`>-`): the action stands on the next line.
const USES_OPEN = /(?:^\s*(?:-\s*)?|[{,]\s*)(['"]?)uses\1\s*:\s*(?:[|>][+-]?\s*)?(?:#.*)?$/;
const NEXT_LINE_VALUE = /^\s*['"]?([^'"#\s,}\]]+)/;
// GitHub-owned first-party action orgs (the trusted tier per OP-9). Matched case-insensitively on the
// `org/` prefix of the action path.
const FIRST_PARTY_ORGS = ["actions/", "github/"];

/** True iff `ref` is a full 40-hex commit SHA — the only ref form that is immutable. */
export function isShaPinned(ref: string | null): boolean {
  return ref !== null && FULL_SHA.test(ref);
}

/** True iff `action` is in a GitHub-owned first-party org (`actions/*` / `github/*`). */
export function isFirstParty(action: string): boolean {
  const a = action.toLowerCase();
  return FIRST_PARTY_ORGS.some((org) => a.startsWith(org));
}

/**
 * Lint the raw text of a GitHub Actions workflow for non-SHA `uses:` refs.
 * Text-based (not a YAML parse) on purpose: it must survive malformed YAML the audit verb feeds it,
 * and it reports line numbers for findings. Docker (`docker://`) and local (`./`) refs are skipped.
 */
export function refLint(workflowText: string): RefLintResult {
  const refs: UsesRef[] = [];
  const lines = workflowText.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    if (/^\s*#/.test(lines[i])) continue; // a commented-out step does not run
    const found = [...lines[i].matchAll(USES)].map(([, , raw]) => ({ raw, at: i })).filter(({ raw }) => !/^[|>]/.test(raw));
    if (USES_OPEN.test(lines[i])) {
      let next = i + 1;
      while (next < lines.length && /^\s*(#|$)/.test(lines[next])) next++;
      const raw = NEXT_LINE_VALUE.exec(lines[next] ?? "")?.[1];
      if (raw && !raw.endsWith(":")) found.push({ raw, at: next });
    }
    for (const { raw, at: row } of found) {
      // local action (./path) and docker refs are not the mutable-tag class — skip.
      if (raw.startsWith("./") || raw.startsWith("docker://")) continue;

      const at = raw.lastIndexOf("@");
      const action = at >= 0 ? raw.slice(0, at) : raw;
      const ref = at >= 0 ? raw.slice(at + 1) : null;
      refs.push({ raw, action, ref, pinned: isShaPinned(ref), firstParty: isFirstParty(action), line: row + 1 });
    }
  }

  const unpinned = refs.filter((r) => !r.pinned);
  return { refs, unpinned, allPinned: unpinned.length === 0 };
}
