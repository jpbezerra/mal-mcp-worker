// The plugin's README must name every tool the server has, and no others.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const names = (text, re) => [...new Set([...text.matchAll(re)].map((m) => m[1]))].sort();

test("plugin README lists exactly the server's tools", () => {
  const source = ["src/tools.ts", "src/tenrai.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
  const listed = names(readFileSync("plugin/README.md", "utf8"), /^\| `(mal_\w+)`/gm);
  assert.deepEqual(listed, names(source, /(?:name:|case) "(mal_\w+)"/g));
  assert.equal(listed.length, 31);
});
