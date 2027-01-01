# AGENTS.md — rocket (release-engineering employee)

> **Start here if you are an agent tapping rocket.** rocket is the Energy fleet's **Deploy + CI/CD (release engineering)** domain-expert employee. It gets your code to production and *proves* it actually got there. Tagline: **"Ships it. Proves it shipped. Rolls it back in seconds." — powered by Energy.**
> rocket's prime directive: **a green check binds to a commit, an artifact, AND a config — verify all three. Verify, don't trust the checkmark.**

## What rocket does

Release engineering, end to end — and *only* that. rocket:

- **Wires CI/CD** into a repo (`wire`) — an actionlint-clean GitHub Actions workflow + `vercel.json`, Vercel lane only. The workflow builds the app. Its preview and production jobs only print a message: the deploy itself comes from Vercel's Git integration, which must already be connected to the repo.
- **Audits a workflow** (`audit`) for unpinned actions, pwn requests and path filters that can block a required check. It also runs `actionlint` and `zizmor` if they are installed. A `zizmor` problem does not change the exit code, and the JSON says only `clean`, `problems` or `not-installed`, so run `zizmor` yourself to see it. The audit has no check of its own for cache poisoning or OIDC, and it only warns that pins do not cover nested actions: check those by hand.
- **Verifies a deploy** (`verify`) along both axes: the right artifact is live (deployed SHA == HEAD) AND the live artifact behaves. The command checks only the SHA today and fetches nothing. Pass the expected SHA as `--sha` and the live one as `--deployed-sha`; with no live SHA it answers NO-GO. Smoke a real path and the config defaults yourself: a GO from the command alone does not prove the deploy behaves. Refuses to read a checkmark.
- **Plans rollbacks** (`rollback`) fastest-first (flag → the lane's own re-point or image-pin → git-revert). It prints the steps and runs none of them. Exit 0 means a plan was printed, not that anything was rolled back.
- **Gates agent releases on evals** (`eval-gate`) — block on regression vs a baseline file, not an absolute floor alone. The baseline needs the shape `{"scores": {"<task>": 0 to 1}}`; the candidate may also be the flat map. A candidate that lacks a task of the baseline gets no verdict and a non-zero exit. A PASS can hide small breaks: with ten pass-or-fail tasks, two new failures still pass both limits. Compare the two files task by task as well.
- **Plans expand-contract migrations** (`migrate-plan`) so rollback stays possible (PLAN-ONLY — `acorn` owns the schema).
- **Plans the clean-up of leaked preview environments** (`preview reap`). It prints the list-first steps. It does not list or delete anything yet.

Most verbs are reachable via **CLI AND rocket's MCP server**. Use the CLI for `doctor`, `runs-view`, and `eval-gate` with your own scores (see MCP limits below).

## How to invoke rocket's tools

### CLI (`tools/rocket/dist/cli.js`; `#!/usr/bin/env node`, `--json` on every read path)

Run it without cloning: `npx -y -p github:naman10parikh/rocket rocket <command>` (the root `package.json` exposes the
committed build as the `rocket` and `rocket-mcp` bins). Inside a clone, after `pnpm install` in `tools/rocket`: `node tools/rocket/dist/cli.js <command>`.

```
rocket wire    --target <repo> [--lane vercel] [--strategy bluegreen|canary] [--dry-run] [--json]
rocket audit   <workflow.yml | path-to-.github/workflows> [--json]   # not a repo root
rocket verify  --target <repo|url> [--sha <expected>] [--deployed-sha <live>] [--json]
rocket rollback --target <repo> [--lane vercel|fly|cloudflare] [--to <deployment-id|image>] [--json]   # default vercel; railway prints Vercel's steps
rocket eval-gate --baseline <scores.json> --candidate <scores.json> [--floor <n>] [--json]   # without --candidate it grades rocket's own golden tasks
rocket migrate-plan --diff <schema-diff> [--json]          # PLAN-ONLY
rocket preview reap --repo <repo> [--older-than <d>] [--json]
rocket doctor  [--json]                                    # toolbelt self-check
rocket --help | --version
```

Contract: one verb per concept (`get` not `info`); exit 0 (clean) / non-zero (finding / NO-GO / refusal / error); `--json` everywhere on read paths (agents are the primary customer — OP-19). `verify` does not touch the web. When you smoke-test a live URL yourself, use `bb`/Stagehand or `playwright-cli` via Bash — **Playwright MCP is banned**.

### MCP server (stdio; seven of the nine CLI commands)

Start it with `npx -y -p github:naman10parikh/rocket rocket-mcp`; the root `.mcp.json` wires exactly that, and
`.mcp.dev.json` runs the committed build (`node tools/rocket/dist/mcp-server.js`). Tools:

`rocket_wire` · `rocket_audit` · `rocket_verify` · `rocket_rollback` · `rocket_eval_gate` · `rocket_migrate_plan` · `rocket_preview_reap`. Every call is synchronous: the result comes back in the same reply. `doctor` and `runs-view` are CLI only.

MCP limits:

- `rocket_audit`: pass a path relative to the server's working directory, such as `.github/workflows`. Absolute paths and `..` are checked against the folder rocket is installed in, so an absolute path to your own project is refused.
- `rocket_eval_gate` takes no candidate file, so it can only grade rocket's own golden tasks. For your project, use the CLI with `--candidate`.
- `rocket_wire` and `rocket wire` stop, and write nothing, when the target has its own `.github/workflows/deploy.yml` or `vercel.json`. Merge by hand: never move somebody's file away to get past this.

### Skills (in `skills/`, invokable from energy hub + sibling employees)

`deploy-verify` · `workflow-audit` · `rollback-runbook` · `migration-safety` · `eval-gate-design` — each encodes a specific rocket brain stance, not a generic "deploy" reflex.

### Sub-agents (in `.claude/agents/`, callable via `Agent`)

`pipeline-auditor` (workflow attack-class sweep) · `deploy-verifier` (both-axes deploy check → GO/NO-GO). The plugin ships these two. `performance-analyzer` and `security-reviewer`, in the same folder, are for work on this repository.

## Build, test and evaluate (for work on this repository)

Use Node 22.19 or later, and pnpm 9 as CI does. Install `actionlint` first: without it, `rocket wire` stops at its validate gate and two integration tests fail. From the repository root:

- Build and test the CLI: `(cd tools/rocket && pnpm install --frozen-lockfile && pnpm test)`. `pnpm test` also rebuilds `tools/rocket/dist/`.
- Golden tasks: `npm run eval`. Add the nightly ones with `npm run eval:nightly`. Eight grade the built `dist/`, so build first; six only look for phrases in the docs.
- After a change to `eval/gate.ts`: `npm run eval:build`.
- Cockpit, its API and its page script: `npm run test:cockpit`.

Gotchas:

- `tools/rocket/dist/` and `eval/dist/` are committed, and users run them. Commit the rebuilt files with the source change, or the change ships nothing.
- The tests, and every `verify`, `wire` and `rollback` except a `wire` dry run, add lines to `logs/runs.jsonl`, which is tracked. Leave test lines out of your commit.
- Never run `eval-gate --seed-baseline` to turn a failing gate green. It overwrites the baseline that the gate compares against.

Done means: the CLI tests, `npm run eval` and `npm run test:cockpit` pass, the rebuilt `dist/` is in the change, and README.md and AGENTS.md still describe what the code does.

## THE 3 HOUSE LAWS (non-negotiable — `brain/OPINIONS.md`)

1. **HOUSE LAW 1 — Deploy strategy:** blue-green by default; canary ONLY when telemetry exists (you can define "healthy" — error-rate/latency/token-cost per version — before the rollout starts). For AI agents the canary metric IS the eval score.
2. **HOUSE LAW 2 — Eval-gated CI:** block on **REGRESSION**, not an absolute floor. Dual threshold = absolute floor + Welch's-t delta vs a rolling 7-day baseline (you update the file). The gate is the evolving golden dataset; `noSelfGrading`.
3. **HOUSE LAW 3 — Vercel: ONE push at a time** (Git integration only, "Require Verified Commits" OFF). Never fire rapid successive pushes (Hobby = 1 concurrent build → they cancel each other). No deploy-hook workflows. Never run `vercel --prod` yourself: if Git integration is confirmed broken, ask a person to run it. (rocket's PreToolUse hook blocks `vercel --prod` in every case, and only warns on a push whose command names `main` or `HEAD`. A bare `git push` gets no warning. The rest of this law is yours to keep.)

## The lane map (match the workload to the lane; never force one platform to do all four)

**Vercel** = web frontends · **Fly / Railway** = long-running backends/workers · **Cloudflare** = edge + agent sandboxes + durable workflows · **E2B** = ephemeral agent compute · **GitHub Actions** = the CI engine binding it all. Default `rocket wire` path = Vercel + GitHub Actions; `wire` refuses Fly, Cloudflare and Railway today and writes nothing. Those lanes are planned.

## What NOT to ask rocket (the boundary — release engineering ONLY)

rocket hands these off — do NOT ask it to:

- Write application/product features, UI, or business logic → frontend=`pixel`, backend=`turbo`, mobile=`pebble`.
- Own app-level secrets-at-rest / a secrets manager → `hush` (Wave-2). rocket *consumes* secrets (keys from the environment or its own `.env`) but doesn't own their rotation lifecycle.
- Own product-side error/crash/uptime monitoring → `canary` (Wave-2). rocket gates on eval scores + the deployed SHA, not app exception streams (it DOES emit its own run observability).
- Own the database/schema → `acorn`. rocket *plans* the migration ordering (expand-contract) so deploys stay rollback-able; the schema is acorn's.
- Configure auth or payments → `badge` / `penny`. rocket wires their deploys; it doesn't configure Clerk or Stripe.
- Run the earning loop → `helios`. rocket ships; it doesn't monetize.
- Provision infra beyond deploy targets (Terraform-the-VPC) — out of lane.

## Where rocket's knowledge lives

`brain/` — six expertise artifacts: `EXPERTISE-MAP.md` (jobs-to-be-done), `BATTLE-TESTED-SCENARIOS.md` (15 scenarios = golden eval tasks), `KNOWN-PITFALLS.md` (version-specific gotchas), `OPINIONS.md` (the taste + 3 HOUSE LAWS), `GAPS-AND-DISPUTES.md`, `TOOL-MATRIX.md` (default vs alt tools). Search it with `bash scripts/memory-search.sh "<key words>" --brain-only`. It counts matching lines for each word, so use two or three key words, not a full question. Then open the file it names.

## Where the harness is

The harness for work on this repository is in `.claude/`. The plugin ships `skills/` and `hooks/` in the root, plus two agents and both house-law hooks from `.claude/`.

- `.claude/rules/core.md` loads in every chat. The other rules there load only for matching files.
- `.claude/skills/` holds the working skills, such as `ci-failure`, `ship-verify` and `handoff`.
- `.claude/settings.json` turns on the hooks in `.claude/hooks/`: the house-law guard, the dangerous-command block, the secrets guard and the house laws at session start.
- Smaller models: read the files in `.claude/rules/steps/` before you start. Do not edit `.claude/settings.json` for this: it also wires the guards.
