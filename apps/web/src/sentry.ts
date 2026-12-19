import * as Sentry from "@sentry/react";
import React from "react";
import { createRoutesFromChildren, matchRoutes, useLocation, useNavigationType } from "react-router";
import { scrubValue } from "@gremlin/shared";

const raidVisit = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("raid");
const worker = import.meta.env.VITE_WORKER_URL || "http://localhost:8787";
const convexUrl = import.meta.env.VITE_CONVEX_URL || "";
const site = import.meta.env.VITE_CONVEX_SITE_URL || convexUrl.replace(".convex.cloud", ".convex.site");

// SENTRY:F01-issues SENTRY:F03-distributed-trace SENTRY:F04-web-vitals SENTRY:F08-replay SENTRY:F09-logs SENTRY:F10-metrics SENTRY:F11-profiling SENTRY:F12-feedback SENTRY:F13-flags SENTRY:F18-sampling SENTRY:F19-csp SENTRY:F20-tunnel SENTRY:F21-scrub
Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE === "production" ? "production" : "development",
  release: import.meta.env.VITE_SENTRY_RELEASE || "gremlin-arena@dev",
  tunnel: site ? `${site}/sentry/tunnel` : undefined,
  tracesSampler: (ctx) => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("raid")) return 1;
    if (typeof ctx.inheritOrSampleWith === "function") return ctx.inheritOrSampleWith(0.3);
    return 0.3;
  },
  tracePropagationTargets: [worker, /\.convex\.(cloud|site)/, /^\//],
  replaysSessionSampleRate: raidVisit ? 1 : 0.2,
  replaysOnErrorSampleRate: 1,
  // Dedupe drops an error that is identical to the last one. Repeating the same failure is the whole point here.
  integrations: (defaults) => [
    ...defaults.filter((integration) => integration.name !== "Dedupe"),
    Sentry.reactRouterV7BrowserTracingIntegration({
      useEffect: React.useEffect,
      useLocation,
      useNavigationType,
      createRoutesFromChildren,
      matchRoutes,
    }),
    Sentry.replayIntegration({
      // The raid page embeds the shop in an iframe. Without this both would write to one replay.
      stickySession: !raidVisit,
      maskAllText: true,
      unmask: [".product-name", ".price"],
      networkDetailAllowUrls: [worker],
    }),
    Sentry.feedbackIntegration({ colorScheme: "dark", triggerLabel: "Report a gremlin", enableScreenshot: true }),
    Sentry.browserProfilingIntegration(),
    Sentry.featureFlagsIntegration(),
    Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
  ],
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

if (raidVisit && typeof window !== "undefined") {
  const raid = new URLSearchParams(window.location.search).get("raid");
  if (raid) {
    Sentry.setTag("raid_id", raid);
    Sentry.setTag("gremlin_id", "G09");
  }
}

export function forceReplay() {
  const replay = Sentry.getClient()?.getIntegrationByName?.("Replay") as { start?: () => void } | undefined;
  replay?.start?.();
}

if (raidVisit) forceReplay();

export function setCheckoutFlag(buggy: boolean) {
  const flags = Sentry.getClient()?.getIntegrationByName?.("FeatureFlags") as { addFeatureFlag?: (name: string, value: boolean) => void } | undefined;
  flags?.addFeatureFlag?.("new-checkout", buggy);
}

export { Sentry };
