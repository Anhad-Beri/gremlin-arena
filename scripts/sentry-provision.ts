import fs from "node:fs";
import path from "node:path";
import { SENTRY_ORG_SLUG } from "../packages/shared/src/projects";

const root = path.resolve(import.meta.dirname, "..");
for (const line of fs.readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
}
const org = process.env.SENTRY_ORG || SENTRY_ORG_SLUG;
const token = process.env.SENTRY_AUTH_TOKEN;

async function post(pathname: string, body: unknown) {
  if (!token) {
    console.log(`skip ${pathname}: SENTRY_AUTH_TOKEN is not set`);
    return;
  }
  const res = await fetch(`https://sentry.io${pathname}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  console.log(`${pathname} -> ${res.status}`);
}

async function main() {
  // SENTRY:F15-uptime SENTRY:F27-cli SENTRY:F28-dashboards SENTRY:F29-ownership SENTRY:F30-convex-native
  const alertsDir = path.join(root, "sentry", "alerts");
  if (fs.existsSync(alertsDir)) {
    for (const file of fs.readdirSync(alertsDir)) {
      const body = JSON.parse(fs.readFileSync(path.join(alertsDir, file), "utf8")) as unknown;
      await post(`/api/0/organizations/${org}/alert-rules/`, body);
    }
  }
  const dashboard = path.join(root, "sentry", "dashboards", "resilience.json");
  if (fs.existsSync(dashboard)) {
    await post(`/api/0/organizations/${org}/dashboards/`, JSON.parse(fs.readFileSync(dashboard, "utf8")));
  }
  const uptime = path.join(root, "sentry", "uptime.json");
  if (fs.existsSync(uptime)) {
    await post(`/api/0/organizations/${org}/uptime/`, JSON.parse(fs.readFileSync(uptime, "utf8")));
  }
  const scrub = path.join(root, "sentry", "data-scrubbing.json");
  if (fs.existsSync(scrub)) {
    console.log("data scrubbing rules are in sentry/data-scrubbing.json. Apply them in Project Settings if the API rejects the payload.");
  }
}

void main();
