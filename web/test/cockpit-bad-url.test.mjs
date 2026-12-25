/**
 * A request path that is not a valid URL ("//") must get an error reply, not stop the cockpit server.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = join(dirname(fileURLToPath(import.meta.url)), "..", "api.js");
const PORT = 7852;

/** GET a raw path; resolve the status, or the error code when the connection drops. */
function get(path) {
  return new Promise((resolve) => {
    const req = request({ host: "127.0.0.1", port: PORT, path, agent: false }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", (err) => resolve(err.code));
    req.end();
  });
}

test("component(failure): GET // gets an error reply and the server stays up", async () => {
  const server = spawn(process.execPath, [API], {
    env: { ...process.env, ROCKET_COCKPIT_PORT: String(PORT) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await once(server.stdout, "data"); // the banner is printed on listen
    assert.equal(await get("//"), 500);
    assert.equal(await get("/api/brain"), 200, "the server still answers");
  } finally {
    server.kill("SIGKILL");
  }
});
