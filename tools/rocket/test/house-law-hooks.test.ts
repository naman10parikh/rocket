/**
 * House-law hook tests: what the two shipped hooks TELL an agent must match AGENTS.md HOUSE LAW 3.
 *
 * An agent never runs `vercel --prod`; if Git integration is confirmed broken, a person runs it. The guard
 * blocks the command in every case, so neither hook may name a case where the agent could run it.
 *
 * Zero-dep (node:test). Runs the REAL scripts under <repo>/.claude/hooks with bash.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const HOOKS = join(REPO_ROOT, ".claude", "hooks");

test("hooks: the session-start laws say never run vercel --prod, and ask a person", () => {
  // CLAUDE_PLUGIN_DATA sends the context file to a temp dir, so the test writes nothing in the repo.
  const dir = mkdtempSync(join(tmpdir(), "rocket-laws-"));
  try {
    const r = spawnSync("bash", [join(HOOKS, "inject-house-laws.sh")], {
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PLUGIN_DATA: dir },
    });
    assert.equal(r.status, 0, r.stderr);
    const text = r.stdout.replace(/\s+/g, " ");
    assert.match(text, /Never run `vercel --prod` yourself/);
    assert.match(text, /ask a person to run it/);
    assert.doesNotMatch(text, /unless Git integration fails/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("hooks: the guard blocks vercel --prod and its message offers no exception", () => {
  const payload = JSON.stringify({ tool_name: "Bash", tool_input: { command: "vercel --prod" } });
  const r = spawnSync("bash", [join(HOOKS, "house-law-guard.sh")], { encoding: "utf8", input: payload });
  assert.equal(r.status, 2, "vercel --prod must stay blocked");
  assert.match(r.stderr, /ask a person to run it/);
  assert.doesNotMatch(r.stderr, /ONLY if Git integration/);
});

test("hooks: the guard blocks vercel --prod with a version in the name, and lets a preview deploy pass", () => {
  const status = (command: string): number | null => {
    const input = JSON.stringify({ tool_name: "Bash", tool_input: { command } });
    return spawnSync("bash", [join(HOOKS, "house-law-guard.sh")], { encoding: "utf8", input }).status;
  };
  assert.equal(status("npx vercel@latest --prod --yes"), 2);
  assert.equal(status("pnpm dlx vercel@44.1.0 deploy --prod"), 2);
  assert.equal(status("npx vercel@latest deploy"), 0);
});

test("hooks: the guard blocks a production deploy in every spelling, and leaves other commands alone", () => {
  const status = (command: string): number | null => {
    const input = JSON.stringify({ tool_name: "Bash", tool_input: { command } });
    return spawnSync("bash", [join(HOOKS, "house-law-guard.sh")], { encoding: "utf8", input }).status;
  };
  const blocked = [
    "vc --prod",
    "npx vc@latest deploy --prod",
    "vercel --target production",
    "vercel deploy --target=production --yes",
    'vercel "--prod"',
    "vercel deploy '--target' 'production'",
    'vercel deploy --env URL="https://a.example/?b=1&c=2" --prod',
    "vercel deploy 2>&1 --prod",
    "vercel deploy --meta sha=$(git log | head -1) --prod",
    "vercel deploy \\\n  --target production",
    "cd web && ./node_modules/.bin/vc --prod",
    "url=$(vc --prod)",
    "url=`vc --prod`",
    'bash -c "vc --prod"',
    'bash -c "vercel --prod"',
    "it's broken; vc --prod",
  ];
  for (const command of blocked) assert.equal(status(command), 2, `must block: ${command}`);
  const allowed = [
    "vc deploy",
    "vercel deploy --target staging",
    "vercel deploy --target preview && echo production",
    "vercel deploy; ./release --prod",
    "vc ls & ./release --target production",
    "npm install --production vercel",
    "git commit -m 'docs: say why vc is not used'",
  ];
  for (const command of allowed) assert.equal(status(command), 0, `must pass: ${command}`);
});
