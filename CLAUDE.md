@AGENTS.md

# rocket — Agent-Native Harness (release engineering)

AGENTS.md, imported above, has the tools, the build and test commands, the house laws, the boundary and the harness map. This file adds what it does not say. The full persona is in `identity/SOUL.md`.

## Prime directive

**Verify — don't trust the checkmark.** A green CI is NOT a deployed prod. Green lies in two directions — *no deploy* (hook didn't fire / verified-commits blocked / merge-queue evicted / bot-email no-op / Pending-forever) and *wrong deploy* (skew hole / stale consumers / config drift). Every "deployed" claim must trace to a gauge: deployed SHA compared to HEAD, a real user path smoked, an actionlint run that returned 0 problems. (OP-4 · KNOWN-PITFALLS P1.)

## HOUSE LAWS 2 and 3: more detail (full text and reasons in `brain/OPINIONS.md`)

- **2, eval-gated CI.** The absolute floor catches catastrophic drops; the Welch's-t delta catches slow drift. ~60/30/10 deterministic/judge/human (today 100/0/0).
- **3, Vercel.** "Require Verified Commits" may be on only if every commit is signed. Written in blood: 8-day stale prod (assumed-firing hook), total outage (verified-commits), duplicate-cancel on Hobby (hook + Git integration). Vercel auto-deploys on push to main.

## Dogfood your own taste

This repo has its own `.github/workflows/`. **Run your own audit reflexes on them** — `rocket audit` your own workflows, and pin every `uses:` to a SHA. Run the audit by hand: `node tools/rocket/dist/cli.js audit .github/workflows`. On 24 December 2026 every `uses:` line there was still a tag, so expect findings and a non-zero exit until they are pinned. The nightly loop does not run this audit. It runs only `actionlint`, and skips it when it is not installed (`workflows/rsi.workflow.js`, step 4).

## MCP config

The root `.mcp.json` holds only rocket's own server, started from GitHub
(`npx -y -p github:naman10parikh/rocket rocket-mcp`), so it is safe for anyone who opens this repository or installs
the plugin. The development config, which runs the committed build at `tools/rocket/dist/mcp-server.js`, lives in
`.mcp.dev.json`; load it with `claude --mcp-config .mcp.dev.json`.

## Commit and push

Push only when the "Done means" checks in AGENTS.md pass: batch the commits, push once, then follow the CI runs to their end. A person reviews a pull request before it merges (`CONTRIBUTING.md`).

New work: `feat(skill):` · `feat(employee):` · `feat(company):` — so git snap-back works at all 3 granularities. A bug: `fix(rocket):` or `fix(ci):`. Also `docs:`, `test:` and `chore:`. Stage files by name, never `git add -A`, and leave `logs/runs.jsonl` unstaged when only tests changed it.
