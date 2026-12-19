import fs from "node:fs";
import { spawnSync } from "node:child_process";

const text = fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const env = {};
for (const raw of text.split(/\n/)) {
  const line = raw.replace(/^\uFEFF/, "").trim();
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, "");
}
const dsn = env.SENTRY_DSN_CONVEX;
if (!dsn) {
  console.log("missing SENTRY_DSN_CONVEX");
  process.exit(1);
}
for (const prod of [false, true]) {
  const args = prod ? ["convex", "env", "set", "--prod", "SENTRY_DSN"] : ["convex", "env", "set", "SENTRY_DSN"];
  const result = spawnSync("npx.cmd", args, { input: dsn, encoding: "utf8", shell: true });
  console.log((result.status === 0 ? "set " : "fail ") + (prod ? "prod" : "dev") + " SENTRY_DSN");
}
