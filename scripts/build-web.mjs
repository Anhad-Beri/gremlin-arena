import { spawnSync } from "node:child_process";
import fs from "node:fs";

const envFile = {};
for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) envFile[match[1]] = match[2].replace(/^"|"$/g, "");
}

const env = {
  ...process.env,
  VITE_CONVEX_URL: "https://kindred-puffin-715.convex.cloud",
  VITE_CONVEX_SITE_URL: "https://kindred-puffin-715.convex.site",
  VITE_WORKER_URL: "https://gremlin-arena-production.up.railway.app",
  VITE_SENTRY_DSN: envFile.VITE_SENTRY_DSN ?? "",
  SENTRY_AUTH_TOKEN: envFile.SENTRY_AUTH_TOKEN ?? "",
  SENTRY_ORG: envFile.SENTRY_ORG || "anhad-beri",
  SENTRY_PROJECT: "gremlin-web",
  SENTRY_RELEASE: "gremlin-arena@prod",
};

const result = spawnSync("pnpm", ["--filter", "web", "build"], {
  env,
  stdio: "inherit",
  shell: true,
});
process.exit(result.status ?? 1);
