import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const file = ".env.local";
const text = fs.readFileSync(file, "utf8");
const env = {};
for (const line of text.split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) env[match[1]] = match[2];
}
const extra = [];
if (!env.TOKEN_ENCRYPTION_KEY) {
  env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  extra.push(`TOKEN_ENCRYPTION_KEY=${env.TOKEN_ENCRYPTION_KEY}`);
}
if (!env.GREMLIN_AGENT_SECRET) {
  env.GREMLIN_AGENT_SECRET = randomUUID() + randomUUID();
  extra.push(`GREMLIN_AGENT_SECRET=${env.GREMLIN_AGENT_SECRET}`);
}
if (extra.length) fs.appendFileSync(file, `\n${extra.join("\n")}\n`);

function convexSet(name, value, prod) {
  const args = ["convex", "env", "set", name, value];
  if (prod) args.splice(3, 0, "--prod");
  const result = spawnSync("npx", args, { shell: true, encoding: "utf8" });
  console.log(`${result.status === 0 ? "set" : "fail"} ${prod ? "prod" : "dev"} ${name}`);
}

for (const name of ["TOKEN_ENCRYPTION_KEY", "GREMLIN_AGENT_SECRET"]) {
  convexSet(name, env[name], false);
  convexSet(name, env[name], true);
}

for (const [name, value] of [
  ["GREMLIN_AGENT_SECRET", env.GREMLIN_AGENT_SECRET],
  ["CONVEX_SITE_URL", "https://kindred-puffin-715.convex.site"],
]) {
  const result = spawnSync(
    "railway",
    ["variable", "set", name, "--stdin", "--skip-deploys", "--service", "gremlin-arena", "--json"],
    { input: value, encoding: "utf8", shell: true },
  );
  console.log(`${result.status === 0 ? "set" : "fail"} railway ${name}`);
}
