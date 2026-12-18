"use node";

import * as Sentry from "@sentry/node";
import { scrubValue } from "../../packages/shared/src/scrub";

let started = false;

function sampleRate(ctx: { name?: string; attributes?: Record<string, unknown>; inheritOrSampleWith?: (rate: number) => number }) {
  const raid = ctx.attributes?.["raid.id"] || (ctx.name ?? "").includes("raid") || (ctx.name ?? "").includes("gremlin");
  if (raid) return 1;
  // SENTRY:F18-sampling — keep parent traces, otherwise sample at 0.3
  if (typeof ctx.inheritOrSampleWith === "function") return ctx.inheritOrSampleWith(0.3);
  return 0.3;
}

export function initSentry() {
  if (started || Sentry.getClient()) {
    started = true;
    return;
  }
  // SENTRY:F01-issues SENTRY:F09-logs SENTRY:F10-metrics SENTRY:F18-sampling SENTRY:F21-scrub
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? "development",
    release: process.env.SENTRY_RELEASE ?? "gremlin-arena@dev",
    tracesSampler: (ctx) => sampleRate(ctx),
    beforeSend(event) {
      return scrubValue(event) as typeof event;
    },
    beforeSendLog(log) {
      return scrubValue(log) as typeof log;
    },
    beforeSendSpan(span) {
      return scrubValue(span) as typeof span;
    },
    beforeSendMetric(metric) {
      return scrubValue(metric) as typeof metric;
    },
  });
  started = true;
}

export async function flushSentry() {
  try {
    await Sentry.flush(2000);
  } catch {
    // short-lived Convex actions must not fail the raid if the transport times out
  }
}

export function outgoingTraceHeaders(trace?: { sentryTrace?: string; baggage?: string }) {
  const fromActive = Sentry.getTraceData();
  const headers: Record<string, string> = { "content-type": "application/json" };
  const sentryTrace = trace?.sentryTrace || fromActive["sentry-trace"];
  const baggage = trace?.baggage || fromActive.baggage;
  if (sentryTrace) headers["sentry-trace"] = sentryTrace;
  if (baggage) headers.baggage = baggage;
  return headers;
}

export function tagGremlin(raidId: string, gremlinId: string) {
  const scope = Sentry.getCurrentScope();
  scope.setTag("raid_id", raidId);
  scope.setTag("gremlin_id", gremlinId);
  scope.setContext("raid", { raidId, gremlinId });
  scope.setFingerprint(["gremlin", gremlinId, "{{ default }}"]);
}

export { Sentry };
