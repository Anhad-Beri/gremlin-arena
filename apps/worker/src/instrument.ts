import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { scrubValue } from "@gremlin/shared";

const here = path.dirname(fileURLToPath(import.meta.url));

function loadEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
}

loadEnv(path.resolve(here, "../../../.env.local"));
loadEnv(path.resolve(here, "../.env.local"));
if (!process.env.SENTRY_DSN && process.env.SENTRY_DSN_WORKER) process.env.SENTRY_DSN = process.env.SENTRY_DSN_WORKER;

// SENTRY:F01-issues SENTRY:F07-agent-tracing SENTRY:F09-logs SENTRY:F10-metrics SENTRY:F11-profiling SENTRY:F18-sampling SENTRY:F21-scrub
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? "development",
  release: process.env.SENTRY_RELEASE ?? "gremlin-arena@dev",
  profileSessionSampleRate: 1,
  profileLifecycle: "trace",
  // Dedupe drops an error that is identical to the last one. Repeating the same failure is the whole point here.
  integrations: (defaults) => [
    ...defaults.filter((integration) => integration.name !== "Dedupe"),
    Sentry.honoIntegration(),
    Sentry.mastraIntegration(),
    Sentry.nodeCronIntegration(),
    nodeProfilingIntegration(),
    // SENTRY:F13-flags
    Sentry.featureFlagsIntegration(),
  ],
  tracesSampler: (ctx) => {
    const name = ctx.name ?? "";
    if (ctx.attributes?.["raid.id"] || name.includes("gremlin") || name.includes("gen_ai")) return 1;
    if (typeof ctx.inheritOrSampleWith === "function") return ctx.inheritOrSampleWith(0.3);
    return 0.3;
  },
  beforeSend(event) {
    return scrubValue(event) as typeof event;
  },
  beforeSendLog(log) {
    return scrubValue(log) as typeof log;
  },
  beforeSendSpan(span) {
    return scrubValue(span) as typeof span;
  },
});
