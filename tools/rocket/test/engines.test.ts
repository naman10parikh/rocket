/**
 * Engines test: the Node floor rocket declares must not be lower than the floor its runtime dependencies need.
 * Both package.json files are checked: the root one serves `npx github:...`, the inner one serves a clone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PKG_DIR = join(dirname(fileURLToPath(import.meta.url)), ".."); // tools/rocket
const REPO_ROOT = join(PKG_DIR, "..", "..");

interface Manifest {
  engines?: { node?: string };
  dependencies?: Record<string, string>;
}

function readManifest(path: string): Manifest {
  return JSON.parse(readFileSync(path, "utf8")) as Manifest;
}

/** ">=22.12.0" → [22, 12, 0]. Any other range form fails the test, so a person looks at it. */
function nodeFloor(manifest: Manifest, label: string): number[] {
  const m = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(manifest.engines?.node ?? "");
  assert.ok(m, `${label} declares engines.node as ">=x.y.z"`);
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

function atLeast(a: number[], b: number[]): boolean {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i]! > b[i]!;
  }
  return true;
}

for (const [label, path] of [
  ["package.json", join(REPO_ROOT, "package.json")],
  ["tools/rocket/package.json", join(PKG_DIR, "package.json")],
] as const) {
  test(`${label}: engines.node covers every runtime dependency`, () => {
    const manifest = readManifest(path);
    const own = nodeFloor(manifest, label);
    const deps = Object.keys(manifest.dependencies ?? {});
    assert.ok(deps.length > 0, `${label} lists runtime dependencies`);
    for (const dep of deps) {
      const needed = nodeFloor(readManifest(join(PKG_DIR, "node_modules", dep, "package.json")), dep);
      assert.ok(atLeast(own, needed), `${label} allows Node ${own.join(".")}, but ${dep} needs ${needed.join(".")}`);
    }
  });
}
