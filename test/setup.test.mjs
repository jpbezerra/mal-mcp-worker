// Runs the guided setup with a fake Wrangler, in a temporary folder.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ID = "a".repeat(32);
const SECRET = "s3cret".repeat(8);

function project({ exists = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "setup-"));
  mkdirSync(join(dir, "node_modules/wrangler/bin"), { recursive: true });
  cpSync("scripts/setup.mjs", join(dir, "setup.mjs"));
  writeFileSync(join(dir, "log"), "");
  writeFileSync(
    join(dir, "node_modules/wrangler/bin/wrangler.js"),
    `const fs = require("fs"); const a = process.argv.slice(2).join(" "); const log = fs.readFileSync("log", "utf8");
fs.appendFileSync("log", a + "\\n");
if (a === "whoami") console.log(log.includes("login") ? "You are logged in" : "You are not authenticated.");
if (a === "deployments list") process.exit(${exists ? 0 : 1});
if (a === "deploy") console.log("Deployed\\n  https://mal.test-sub.workers.dev");`
  );
  // Answer the final health check without touching the network.
  writeFileSync(join(dir, "net.mjs"), "globalThis.fetch = async () => new Response('ok');");
  return dir;
}

function run(dir, answers) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "./net.mjs", "setup.mjs"], { cwd: dir });
    let out = "";
    let seen = 0;
    const queue = [...answers];
    child.stdout.on("data", (chunk) => {
      out += chunk;
      while (queue.length && out.indexOf(queue[0][0], seen) !== -1) {
        seen = out.indexOf(queue[0][0], seen) + queue[0][0].length;
        child.stdin.write(queue.shift()[1] + "\n");
      }
    });
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("close", (code) => resolve({ code, out, log: readFileSync(join(dir, "log"), "utf8") }));
  });
}

test("guided setup, then a second run that keeps the saved values", async () => {
  const dir = project();
  const first = await run(dir, [
    ["Client ID: ", "too-short"],
    ["Client ID: ", ID],
    ["Client Secret: ", SECRET],
    ["can sign in): ", "Some_User"],
    ["each request): ", "me@example.com"],
  ]);
  assert.equal(first.code, 0, first.out);
  assert.match(first.log, /whoami\nlogin\nwhoami\ndeployments list\ndeploy\nsecret bulk \.dev\.vars/);
  assert.match(first.out, /https:\/\/mal\.test-sub\.workers\.dev\/auth\/callback/);
  assert.match(first.out, /https:\/\/mal\.test-sub\.workers\.dev\/mcp/);
  assert.ok(!first.out.includes(ID) && !first.out.includes(SECRET), "secrets must not be printed");
  const vars = readFileSync(join(dir, ".dev.vars"), "utf8");
  assert.match(vars, new RegExp(`MAL_CLIENT_ID=${ID}\nMAL_CLIENT_SECRET=${SECRET}\nSESSION_SECRET=[0-9a-f]{64}\nALLOWED_MAL_USER=Some_User\nCONTACT_EMAIL=me@example.com\n`));
  if (process.platform !== "win32") assert.equal(statSync(join(dir, ".dev.vars")).mode & 0o777, 0o600);

  const second = await run(dir, [
    ["saved one]: ", ""],
    ["saved one]: ", ""],
    ["[Some_User]: ", "Other"],
    ["[me@example.com]: ", ""],
  ]);
  assert.equal(second.code, 0, second.out);
  assert.equal(readFileSync(join(dir, ".dev.vars"), "utf8"), vars.replace("Some_User", "Other"));
});

test("asks before replacing an existing Worker", async () => {
  const res = await run(project({ exists: true }), [["(yes/no): ", "no"]]);
  assert.equal(res.code, 0, res.out);
  assert.ok(!/^deploy$/m.test(res.log));
});
