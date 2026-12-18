import { spawnSync } from "node:child_process";
import fs from "node:fs";

const env = {};
for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) env[match[1]] = match[2].replace(/^"|"$/g, "");
}

const pairs = {
  SENTRY_DSN: env.SENTRY_DSN_WORKER,
  CONVEX_URL: "https://kindred-puffin-715.convex.cloud",
  WORKER_SHARED_SECRET: env.WORKER_SHARED_SECRET,
  XAI_API_KEY: env.XAI_API_KEY,
  MODEL_ID: env.MODEL_ID || "grok-3-mini",
  ANCHOR_API_KEY: env.ANCHOR_API_KEY,
  SENTRY_ACCESS_TOKEN: env.SENTRY_ACCESS_TOKEN,
  SENTRY_ORG: env.SENTRY_ORG || "anhad-beri",
  PORT: "8787",
  WEB_URL: process.env.WEB_URL || "http://localhost:5173",
  SENTRY_ENVIRONMENT: "production",
  SENTRY_RELEASE: "gremlin-arena@prod",
};

for (const [name, value] of Object.entries(pairs)) {
  if (!value) {
    console.log(`skip ${name}`);
    continue;
  }
  const result = spawnSync(
    "railway",
    ["variable", "set", name, "--stdin", "--skip-deploys", "--service", "gremlin-arena", "--json"],
    { input: value, encoding: "utf8", shell: true },
  );
  const ok = result.status === 0;
  console.log(`${ok ? "set" : "fail"} ${name}`);
  if (!ok) {
    const text = `${result.error?.message ?? ""}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`.split(value).join("[redacted]");
    console.log(text.slice(0, 400));
  }
}
