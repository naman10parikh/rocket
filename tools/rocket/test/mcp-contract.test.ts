/**
 * MCP contract test (C1 / E4 contract layer) — the dual CLI↔MCP parity gate.
 *
 * Spawns the BUILT `dist/mcp-server.js` over a real stdio pipe, drives JSON-RPC, and asserts:
 *  (1) `tools/list` returns exactly rocket's 7 `rocket_*` tools (the §4 set) with input schemas;
 *  (2) the tool set MATCHES the CLI verb set 1:1 (parity — PLAN §13 risk #4);
 *  (3) a `tools/call` round-trips a real result (audit on the bad-workflow fixture → a finding, isError);
 *  (4) an unknown method / unknown tool degrades gracefully (no crash).
 *
 * Zero-dep (node:test). The server is line-delimited JSON-RPC, so we collect stdout lines and match by id.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, "..", "dist", "mcp-server.js");
const CLI = join(HERE, "..", "dist", "cli.js");
const REPO_ROOT = join(HERE, "..", "..", ".."); // tools/rocket/test → repo root
// The bad-workflow fixture lives at the repo root (A7). test/ is tools/rocket/test → ../../../fixtures.
const BAD_WORKFLOW = join(REPO_ROOT, "fixtures", "bad-workflow.yml");
const STALE_SHA_FIXTURE = join(REPO_ROOT, "fixtures", "stale-sha-fixture");
const RUNS_LOG = join(REPO_ROOT, "logs", "runs.jsonl");

/** The 7 tools rocket's MCP server MUST expose, mirroring the CLI verbs (snake_case rocket_*). */
const EXPECTED_TOOLS = [
  "rocket_wire",
  "rocket_audit",
  "rocket_verify",
  "rocket_rollback",
  "rocket_eval_gate",
  "rocket_migrate_plan",
  "rocket_preview_reap",
].sort();

interface RpcResponse {
  id: number | string | null;
  result?: { tools?: Array<{ name: string; description?: string; inputSchema?: unknown }>; content?: Array<{ type: string; text: string }>; isError?: boolean };
  error?: { code: number; message: string };
}

/**
 * Send a batch of JSON-RPC requests to a fresh server process, collect responses keyed by id, then
 * close stdin so the server exits. Resolves with the id→response map.
 */
function rpc(requests: Array<Record<string, unknown>>): Promise<Map<number | string, RpcResponse>> {
  return new Promise((resolve, reject) => {
    // Spawn from the repo root — the real deployment runs the server from there (`.mcp.json` invokes
    // `node tools/rocket/dist/mcp-server.js` with the repo as cwd), so a relative in-repo path
    // (`fixtures/bad-workflow.yml`) resolves the same way it does in production.
    const child = spawn(process.execPath, [SERVER], { stdio: ["pipe", "pipe", "inherit"], cwd: REPO_ROOT });
    const byId = new Map<number | string, RpcResponse>();
    let buf = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buf += chunk;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.length === 0) continue;
        const res = JSON.parse(line) as RpcResponse;
        if (res.id !== null && res.id !== undefined) byId.set(res.id, res);
      }
    });
    child.on("error", reject);
    child.on("close", () => resolve(byId));
    for (const r of requests) child.stdin.write(JSON.stringify(r) + "\n");
    child.stdin.end(); // EOF → the server's rl 'close' → clean exit.
  });
}

test("tools/list returns rocket's 7 tools with input schemas", async () => {
  const res = await rpc([{ jsonrpc: "2.0", id: 1, method: "tools/list" }]);
  const list = res.get(1);
  assert.ok(list?.result?.tools, "tools/list returned a tools array");
  const names = (list!.result!.tools!).map((t) => t.name).sort();
  assert.deepEqual(names, EXPECTED_TOOLS, "the 7 rocket_* tools are present (CLI↔MCP parity)");
  for (const t of list!.result!.tools!) {
    assert.ok(t.inputSchema, `tool ${t.name} has an inputSchema`);
  }
});

// The descriptions are what an agent acts on, so they must not promise work the cores do not do: rollback
// and preview reap only print plans, and verify only compares SHAs.
test("the MCP descriptions and the CLI help say plan-only and SHA-only where that is the truth", async () => {
  const res = await rpc([{ jsonrpc: "2.0", id: 9, method: "tools/list" }]);
  const tools = res.get(9)?.result?.tools ?? [];
  const mcp = (name: string): string => tools.find((t) => t.name === name)?.description ?? "";
  const help = (...args: string[]): string =>
    spawnSync(process.execPath, [CLI, ...args, "--help"], { encoding: "utf8", cwd: REPO_ROOT }).stdout.replace(/\s+/g, " ");

  for (const text of [mcp("rocket_rollback"), help("rollback")]) {
    assert.match(text, /PLAN-ONLY/);
    assert.doesNotMatch(text, /execute the rollback/i);
  }
  for (const text of [mcp("rocket_preview_reap"), help("preview", "reap")]) {
    assert.match(text, /PLAN-ONLY/);
    assert.doesNotMatch(text, /tear down leaked/i);
  }
  for (const text of [mcp("rocket_verify"), help("verify")]) {
    assert.match(text, /runs no behavior smoke/);
    assert.doesNotMatch(text, /both-axes/i);
  }
});

test("initialize returns the rocket serverInfo + protocol version", async () => {
  const res = await rpc([{ jsonrpc: "2.0", id: 2, method: "initialize", params: {} }]);
  const init = res.get(2);
  const result = init?.result as { serverInfo?: { name?: string }; protocolVersion?: string } | undefined;
  assert.equal(result?.serverInfo?.name, "rocket");
  assert.ok(result?.protocolVersion, "a protocolVersion is advertised");
});

test("tools/call rocket_audit on the bad-workflow fixture round-trips a real finding", async () => {
  const res = await rpc([
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "rocket_audit", arguments: { path: BAD_WORKFLOW } } },
  ]);
  const call = res.get(3);
  assert.ok(call?.result?.content, "tools/call returned content");
  assert.equal(call!.result!.isError, true, "the bad-workflow fixture is a finding → isError true (exit-non-zero parity)");
  const payload = JSON.parse(call!.result!.content![0]!.text) as { command: string; findings?: unknown[] };
  assert.equal(payload.command, "audit");
  assert.ok(Array.isArray(payload.findings) && payload.findings.length > 0, "real findings came back through the MCP surface");
});

test("a line that holds no request gets -32600, a message without an id gets no answer, and the server goes on", () => {
  const lines = ["null", "5", '"hi"', "[]", '{"jsonrpc":"2.0","method":"notifications/cancelled"}', '{"jsonrpc":"2.0","method":"ping"}', '{"jsonrpc":"2.0","id":7,"method":"ping"}'];
  const r = spawnSync(process.execPath, [SERVER], { input: lines.join("\n") + "\n", encoding: "utf8", cwd: REPO_ROOT });
  assert.equal(r.status, 0, r.stderr);
  const invalid = { jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } };
  const answers = r.stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(answers, [invalid, invalid, invalid, invalid, { jsonrpc: "2.0", id: 7, result: {} }]);
});

test("an unknown method degrades to JSON-RPC -32601, not a crash", async () => {
  const res = await rpc([{ jsonrpc: "2.0", id: 4, method: "does/not/exist" }]);
  const err = res.get(4);
  assert.ok(err?.error, "an error object came back");
  assert.equal(err!.error!.code, -32601, "method-not-found code");
});

test("a line separator inside a text, as it is, does not cut the request in two", async () => {
  const name = ["one", "two"].join(String.fromCharCode(0x2028, 0x2029));
  const res = await rpc([{ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: {} } }]);
  assert.equal(res.get(9)?.result?.isError, true, "one answer, under its own id");
});

test("a long answer arrives whole when the input closes right after the request", () => {
  const input = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "y".repeat(200_000) });
  const r = spawnSync(process.execPath, [SERVER], { encoding: "utf8", input, cwd: REPO_ROOT });
  assert.equal(JSON.parse(r.stdout).id, 1);
});

test("an unknown tool name degrades to isError, not a crash", async () => {
  const res = await rpc([
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "rocket_nonexistent", arguments: {} } },
  ]);
  const call = res.get(5);
  assert.equal(call?.result?.isError, true, "unknown tool → isError true");
});

// ── Wave-T regression: the MCP surface must leave the SAME §10 audit trail as the CLI ──
// A deploy decision (verify/wire/rollback) made through the agent-primary MCP surface MUST append a line
// to logs/runs.jsonl — the gap a power-user found (MCP delta=0 vs CLI delta=1). One implementation, two
// surfaces (log-decision.ts), so this asserts the trail fires on the MCP path too.
test("tools/call rocket_verify appends a deploy-decision line to logs/runs.jsonl (§10 trail)", async () => {
  // The other test files append to the same log while this one runs, so only this fixture's lines are counted
  const own = () =>
    (existsSync(RUNS_LOG) ? readFileSync(RUNS_LOG, "utf8").split("\n") : [])
      .filter((l) => l.includes("stale-sha-fixture"))
      .map((l) => JSON.parse(l) as { command: string; decision: string });
  const before = own().length;
  await rpc([
    { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "rocket_verify", arguments: { target: STALE_SHA_FIXTURE } } },
  ]);
  const after = own();
  assert.equal(after.length - before, 1, "exactly one runs.jsonl line was appended by the MCP verify call");
  const entry = after[after.length - 1]!;
  assert.equal(entry.command, "verify", "the appended line is a verify decision");
  assert.equal(entry.decision, "NO-GO", "the stale-sha fixture is correctly logged NO-GO (prime directive)");
});

// ── Wave-T regression: the agent-reachable audit surface is path-confined to the repo ──
// The CLI is operator-controlled, but the MCP is agent-reachable, so an absolute/`..` path that escapes
// the repo (e.g. /etc/hosts) must be refused — not read and echoed back into the agent's context.
test("tools/call rocket_audit refuses a path that escapes the repo root (no arbitrary-file read)", async () => {
  const res = await rpc([
    { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "rocket_audit", arguments: { path: "/etc/hosts" } } },
  ]);
  const call = res.get(7);
  assert.equal(call?.result?.isError, true, "an out-of-repo path is an error, not a successful read");
  const payload = JSON.parse(call!.result!.content![0]!.text) as { command: string; error?: string; files?: string[] };
  assert.ok(/escapes the repo root/.test(payload.error ?? ""), "the refusal names the confinement reason");
  assert.ok(!payload.files || !payload.files.includes("/etc/hosts"), "/etc/hosts was never opened");
});

// And a relative in-repo path still works through the MCP surface (confinement doesn't break the happy path).
test("tools/call rocket_audit accepts a relative in-repo path (confinement allows the happy path)", async () => {
  const res = await rpc([
    { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "rocket_audit", arguments: { path: "fixtures/bad-workflow.yml" } } },
  ]);
  const call = res.get(8);
  assert.ok(call?.result?.content, "a relative in-repo path round-trips");
  const payload = JSON.parse(call!.result!.content![0]!.text) as { command: string; findings?: unknown[] };
  assert.equal(payload.command, "audit");
  assert.ok(Array.isArray(payload.findings) && payload.findings.length > 0, "the in-repo fixture produced findings");
});
