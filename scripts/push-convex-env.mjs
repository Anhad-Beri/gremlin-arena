import { spawnSync } from "node:child_process";
import fs from "node:fs";

function projectIdFromDsn(dsn) {
  try {
    const url = new URL(dsn);
    return url.pathname.replace(/^\//, "").split("/")[0] || null;
  } catch {
    return null;
  }
}

const env = {};
for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) env[match[1]] = match[2];
}

const ids = [env.VITE_SENTRY_DSN, env.SENTRY_DSN_WORKER, env.SENTRY_DSN_CONVEX]
  .map((dsn) => projectIdFromDsn(dsn))
  .filter(Boolean);

const pairs = {
  SENTRY_DSN: env.SENTRY_DSN_CONVEX,
  SENTRY_DSN_WEB: env.VITE_SENTRY_DSN,
  SENTRY_DSN_WORKER: env.SENTRY_DSN_WORKER,
  SENTRY_AUTH_TOKEN: env.SENTRY_AUTH_TOKEN,
  SENTRY_ORG: env.SENTRY_ORG || "anhad-beri",
  SENTRY_WEB_PROJECT: "gremlin-web",
  SENTRY_WORKER_PROJECT: "gremlin-worker",
  SENTRY_CONVEX_PROJECT: "gremlin-convex",
  WORKER_SHARED_SECRET: env.WORKER_SHARED_SECRET,
  WORKER_URL: process.env.WORKER_URL || "http://localhost:8787",
  SENTRY_PROJECT_IDS: ids.join(","),
};

for (const [name, value] of Object.entries(pairs)) {
  if (!value) {
    console.log(`skip ${name}`);
    continue;
  }
  const args = ["convex", "env", "set", name, value];
  if (process.env.TARGET === "prod") args.splice(2, 0, "--prod");
  const result = spawnSync("npx", args, {
    shell: true,
    encoding: "utf8",
  });
  console.log(`${result.status === 0 ? "set" : "fail"} ${name}`);
}
