"use node";

import { SENTRY_FEATURES } from "../packages/shared/src/gremlins";
import { action } from "./_generated/server";
import { sentryFetch, sentryOrg } from "./lib/sentryApi";

const FILES: Record<string, string> = {
  F01: "apps/web/src/sentry.ts",
  F02: "apps/web/src/main.tsx",
  F03: "apps/web/src/sentry.ts",
  F04: "apps/web/src/sentry.ts",
  F05: "apps/worker/src/victim/catalog.ts",
  F06: "convex/shopActions.ts",
  F07: "apps/worker/src/agents.ts",
  F08: "apps/web/src/sentry.ts",
  F09: "convex/gremlinActions.ts",
  F10: "apps/worker/src/index.ts",
  F11: "apps/worker/src/instrument.ts",
  F12: "apps/web/src/sentry.ts",
  F13: "apps/web/src/sentry.ts",
  F14: "convex/cronsNode.ts",
  F15: "scripts/sentry-provision.ts",
  F16: "convex/fixes.ts",
  F17: "apps/web/src/sentry.ts",
  F18: "convex/lib/sentry.ts",
  F19: "apps/web/vercel.json",
  F20: "convex/http.ts",
  F21: "packages/shared/src/scrub.ts",
  F22: "apps/worker/src/index.ts",
  F23: "convex/http.ts",
  F24: "convex/detection.ts",
  F25: "convex/seer.ts",
  F26: "apps/worker/src/agents.ts",
  F27: "scripts/sentry-provision.ts",
  F28: "sentry/dashboards/resilience.json",
  F29: "scripts/sentry-provision.ts",
  F30: "convex/lib/sentry.ts",
  F31: "convex/audit.ts",
  F32: "convex/drill.ts",
  F33: "packages/agent/src/index.ts",
};

export const check = action({
  args: {},
  handler: async () => {
    // SENTRY:F24-rest-api
    const org = sentryOrg();
    const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?statsPeriod=24h&limit=5`);
    const spans = await sentryFetch(`/api/0/organizations/${org}/events/?dataset=spans&statsPeriod=24h&per_page=1&field=id`);
    const logs = await sentryFetch(`/api/0/organizations/${org}/events/?dataset=logs&statsPeriod=24h&per_page=1&field=id`);
    const replays = await sentryFetch(`/api/0/organizations/${org}/replays/?statsPeriod=24h&per_page=1`);
    const monitors = await sentryFetch(`/api/0/organizations/${org}/monitors/`);
    const detectors = await sentryFetch(`/api/0/organizations/${org}/detectors/`);
    const webErrors = await sentryFetch(`/api/0/organizations/${org}/events/?dataset=errors&statsPeriod=24h&per_page=1&field=id&query=${encodeURIComponent("project:gremlin-web")}`);
    const convexErrors = await sentryFetch(`/api/0/organizations/${org}/events/?dataset=errors&statsPeriod=24h&per_page=1&field=id&query=${encodeURIComponent("project:gremlin-convex")}`);
    const has = (result: { ok: boolean; body: unknown }) => {
      if (!result.ok) return false;
      if (Array.isArray(result.body)) return result.body.length > 0;
      const data = result.body && typeof result.body === "object" ? (result.body as { data?: unknown[] }).data : undefined;
      return Array.isArray(data) && data.length > 0;
    };
    const detectorText = JSON.stringify(detectors.body ?? "");
    const verified = new Map<string, string>();
    if (has(issues) || has(webErrors)) verified.set("F01", "Error events or issues arrived in the last 24h");
    if (has(spans)) verified.set("F03", "Spans arrived in the last 24h");
    if (has(replays)) verified.set("F08", "A replay arrived in the last 24h");
    if (has(logs)) verified.set("F09", "Logs arrived in the last 24h");
    if (has(monitors)) verified.set("F14", "A cron monitor exists");
    if (detectors.ok && detectorText.includes("Gremlin Arena")) verified.set("F16", "A Gremlin Arena monitor exists");
    if (has(webErrors)) verified.set("F20", "gremlin-web stored an error in the last 24h");
    if (has(convexErrors)) verified.set("F30", "gremlin-convex stored an error in the last 24h");
    const checkedAt = Date.now();
    return SENTRY_FEATURES.map((feature) => {
      const evidence = verified.get(feature.id);
      const file = FILES[feature.id] ?? "docs/SENTRY_COVERAGE.md";
      if (evidence) return { id: feature.id, name: feature.name, state: "Verified live", detail: evidence, href: `https://github.com/Anhad-Beri/gremlin-arena/blob/main/${file}`, checkedAt };
      if (feature.id === "F15") return { id: feature.id, name: feature.name, state: "Not available on this plan/setup", detail: "Uptime monitor create returned 405. Create it in the Sentry UI.", href: `https://github.com/Anhad-Beri/gremlin-arena/blob/main/${file}`, checkedAt };
      if (feature.id === "F23") return { id: feature.id, name: feature.name, state: "Not available on this plan/setup", detail: "Webhook secret is not configured, so detection polls the API.", href: `https://github.com/Anhad-Beri/gremlin-arena/blob/main/${file}`, checkedAt };
      return { id: feature.id, name: feature.name, state: "Implemented in code", detail: "No live Sentry evidence in the last 24h.", href: `https://github.com/Anhad-Beri/gremlin-arena/blob/main/${file}`, checkedAt };
    });
  },
});
