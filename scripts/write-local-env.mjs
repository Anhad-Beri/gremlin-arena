import crypto from "node:crypto";
import fs from "node:fs";

const text = fs.readFileSync(".env.local", "utf8");
const env = {};
for (const line of text.split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) env[match[1]] = match[2];
}
const extra = [];
if (!env.WORKER_SHARED_SECRET) {
  env.WORKER_SHARED_SECRET = crypto.randomBytes(24).toString("hex");
  extra.push(`WORKER_SHARED_SECRET=${env.WORKER_SHARED_SECRET}`);
}
if (!env.MODEL_ID) {
  env.MODEL_ID = "grok-3-mini";
  extra.push("MODEL_ID=grok-3-mini");
}
if (extra.length) fs.appendFileSync(".env.local", `\n${extra.join("\n")}\n`);

fs.writeFileSync(
  "apps/web/.env.local",
  `VITE_CONVEX_URL=${env.CONVEX_URL}\nVITE_CONVEX_SITE_URL=${env.CONVEX_SITE_URL}\nVITE_SENTRY_DSN=${env.VITE_SENTRY_DSN}\nVITE_WORKER_URL=http://localhost:8787\n`,
);
fs.writeFileSync(
  "apps/worker/.env.local",
  `SENTRY_DSN=${env.SENTRY_DSN_WORKER}\nCONVEX_URL=${env.CONVEX_URL}\nWORKER_SHARED_SECRET=${env.WORKER_SHARED_SECRET}\nXAI_API_KEY=${env.XAI_API_KEY}\nMODEL_ID=${env.MODEL_ID}\nANCHOR_API_KEY=${env.ANCHOR_API_KEY}\nSENTRY_ACCESS_TOKEN=${env.SENTRY_ACCESS_TOKEN}\nSENTRY_ORG=${env.SENTRY_ORG || "anhad-beri"}\nPORT=8787\nWEB_URL=http://localhost:5173\n`,
);
console.log("local env files ready");
