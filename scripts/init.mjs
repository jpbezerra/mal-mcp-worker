// Creates .dev.vars with a random SESSION_SECRET, without printing any secret.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const [user, contact] = process.argv.slice(2);
if (!/^[\w-]+$/.test(user ?? "") || !/^[^\s@"'$]+@[^\s@"'$]+$/.test(contact ?? "")) {
  console.error("Usage: npm run init -- <mal-username> <contact-email>");
  process.exit(1);
}

try {
  writeFileSync(
    ".dev.vars",
    `# From https://myanimelist.net/apiconfig
MAL_CLIENT_ID=
MAL_CLIENT_SECRET=

SESSION_SECRET=${randomBytes(32).toString("hex")}
ALLOWED_MAL_USER=${user}
CONTACT_EMAIL=${contact}
`,
    { flag: "wx", mode: 0o600 } // never overwrite an existing file
  );
} catch (err) {
  if (err.code !== "EEXIST") throw err;
  console.error(".dev.vars already exists. Edit it instead.");
  process.exit(1);
}
console.log("Created .dev.vars. Fill in MAL_CLIENT_ID and MAL_CLIENT_SECRET.");
