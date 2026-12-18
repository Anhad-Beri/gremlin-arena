import { spawnSync } from "node:child_process";
import fs from "node:fs";

const env = {};
for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) env[match[1]] = match[2].replace(/^"|"$/g, "");
}

const pairs = {
  VITE_CONVEX_URL: "https://kindred-puffin-715.convex.cloud",
  VITE_CONVEX_SITE_URL: "https://kindred-puffin-715.convex.site",
  VITE_SENTRY_DSN: env.VITE_SENTRY_DSN,
  VITE_WORKER_URL: process.env.VITE_WORKER_URL || "http://localhost:8787",
  SENTRY_AUTH_TOKEN: env.SENTRY_AUTH_TOKEN,
  SENTRY_ORG: env.SENTRY_ORG || "anhad-beri",
  SENTRY_PROJECT: "gremlin-web",
};

for (const [name, value] of Object.entries(pairs)) {
  if (!value) {
    console.log(`skip ${name}`);
    continue;
  }
  const result = spawnSync(
    "vercel",
    [
      "env",
      "add",
      name,
      "--environment",
      "production",
      "--value",
      value,
      "--yes",
      "--force",
      "--sensitive",
    ],
    { encoding: "utf8" },
  );
  const ok = result.status === 0;
  console.log(`${ok ? "set" : "fail"} ${name}`);
  if (!ok) {
    const text = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.replace(value, "[redacted]");
    console.log(text.slice(0, 400));
  }
}
