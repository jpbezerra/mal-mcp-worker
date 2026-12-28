// Guided setup: Cloudflare sign-in, deploy, MAL app, secrets and a final check.
// Safe to run again. Secrets are typed here, never printed, and saved only to .dev.vars.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const WRANGLER = "node_modules/wrangler/bin/wrangler.js";
const FILE = ".dev.vars";

if (!existsSync(WRANGLER)) {
  console.error("Run `npm install` first.");
  process.exit(1);
}

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) });
rl.on("SIGINT", () => process.exit(130));

async function ask(question, valid, hint, { secret = false, current } = {}) {
  for (;;) {
    const prompt = `${question}${current ? (secret ? " [Enter keeps the saved one]" : ` [${current}]`) : ""}: `;
    if (secret) process.stdout.write(prompt);
    hidden = secret;
    const answer = (await rl.question(secret ? "" : prompt)).trim() || current || "";
    hidden = false;
    if (secret) process.stdout.write("\n");
    if (valid.test(answer)) return answer;
    console.log(`  ${hint}`);
  }
}

function wrangler(args, { show = false } = {}) {
  const res = spawnSync(process.execPath, [WRANGLER, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
  });
  const text = `${res.stdout}${res.stderr}`;
  if (show && res.status !== 0) {
    console.error(text);
    process.exit(1);
  }
  return { ok: res.status === 0, text };
}

const saved = existsSync(FILE)
  ? Object.fromEntries([...readFileSync(FILE, "utf8").matchAll(/^([A-Z_]+)=(.*)$/gm)].map((m) => [m[1], m[2].trim()]))
  : {};

console.log("\n1/4  Cloudflare sign-in");
const signedIn = () => !/not authenticated|not logged in/i.test(wrangler(["whoami"]).text);
if (!signedIn()) {
  console.log("Your browser will open. Create a free account if you don't have one, then approve access.");
  rl.pause();
  spawnSync(process.execPath, [WRANGLER, "login"], { stdio: "inherit" });
  rl.resume();
  if (!signedIn()) {
    console.error("Cloudflare sign-in did not finish. Run `npm run setup` again.");
    process.exit(1);
  }
}
console.log("Signed in.");

console.log("\n2/4  Deploy");
if (!saved.SESSION_SECRET && wrangler(["deployments", "list"]).ok) {
  const answer = await ask(
    "Your account already has a Worker with this name. Replace it? (yes/no)",
    /^(yes|no)$/i,
    "Type yes or no."
  );
  if (!/^yes$/i.test(answer)) {
    console.log("Nothing changed. Edit `name` in wrangler.toml and run `npm run setup` again.");
    process.exit(0);
  }
}
console.log("Deploying, this takes a moment...");
const url = wrangler(["deploy"], { show: true }).text.match(/https:\/\/\S+\.workers\.dev/)?.[0];
if (!url) {
  console.error("Deployed, but no workers.dev URL was found. Enable it in the Cloudflare dashboard and run this again.");
  process.exit(1);
}
console.log(`Your server: ${url}`);

console.log(`
3/4  MyAnimeList app

Open https://myanimelist.net/apiconfig/create and fill in:

  App Name           mal-mcp-worker
  App Type           web
  App Description    Personal MCP server that lets my AI assistant search anime and manga and manage my own list
  App Redirect URL   ${url}/auth/callback
  Homepage URL       https://github.com/jpbezerra/mal-mcp-worker
  App Logo URL       ${url}/logo.png
  Commercial         non-commercial
  Name               your name
  Purpose of Use     the closest to personal use

Submit it, click "Return to list", then "Edit" on the app to see the Client ID and Client Secret.
What you paste for these two stays hidden.
`);
const settings = {
  MAL_CLIENT_ID: await ask("Client ID", /^[0-9a-f]{32}$/i, "It should be 32 letters and numbers.", {
    secret: true,
    current: saved.MAL_CLIENT_ID,
  }),
  MAL_CLIENT_SECRET: await ask("Client Secret", /^[\w-]{32,}$/, "That looks too short. Copy the whole value.", {
    secret: true,
    current: saved.MAL_CLIENT_SECRET,
  }),
  SESSION_SECRET: saved.SESSION_SECRET || randomBytes(32).toString("hex"),
  ALLOWED_MAL_USER: await ask(
    "Your MAL username (only this account can sign in)",
    /^([\w-]+|\*)$/,
    "Use your username, not your email.",
    { current: saved.ALLOWED_MAL_USER }
  ),
  CONTACT_EMAIL: await ask(
    "Contact email (any address; sent to MAL with each request)",
    /^[^\s@"'$#]+@[^\s@"'$#]+$/,
    "That is not an email address.",
    { current: saved.CONTACT_EMAIL }
  ),
};
rl.close();
writeFileSync(FILE, Object.entries(settings).map(([k, v]) => `${k}=${v}\n`).join(""), { mode: 0o600 });

console.log("\n4/4  Finishing");
wrangler(["secret", "bulk", FILE], { show: true });
let online = false;
for (let i = 0; i < 20 && !online; i++) {
  online = await fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
  if (!online) await new Promise((resolve) => setTimeout(resolve, 3000));
}
console.log(`${online ? "Your server is online." : "Settings saved. A new address can take a few more minutes to come online."}

Connect it:
  Claude app or website: add a custom connector with the URL
    ${url}/mcp
  Claude Code:
    claude mcp add --scope user --transport http myanimelist ${url}/mcp
    then type /mcp and sign in
`);
