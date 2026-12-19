"use node";

import { SENTRY_FEATURES } from "../packages/shared/src/gremlins";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { sentryFetch, sentryOrg } from "./lib/sentryApi";

const FILES: Record<string, string> = {
  F01: "apps/web/src/sentry.ts",
  F02: "apps/web/src/main.tsx",
  F03: "apps/web/src/sentry.ts",
  F04: "apps/web/src/sentry.ts",
  F05: "apps/worker/src/catalog.ts",
  F06: "convex/fulfillmentNode.ts",
  F07: "apps/worker/src/agents.ts",
  F08: "apps/web/src/sentry.ts",
  F09: "convex/gremlinActions.ts",
  F10: "apps/worker/src/index.ts",
  F11: "apps/worker/src/instrument.ts",
  F12: "apps/web/src/sentry.ts",
  F13: "apps/worker/src/index.ts",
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
  handler: async (ctx): Promise<Array<{ id: string; name: string; state: string; detail: string; href: string; checkedAt: number }>> => {
    // SENTRY:F24-rest-api
    const base = `/api/0/organizations/${sentryOrg()}`;
    const events = (dataset: string, query: string) => `${base}/events/?dataset=${dataset}&statsPeriod=24h&per_page=1&field=id&query=${encodeURIComponent(query)}`;
    const issues = (query: string) => `${base}/issues/?statsPeriod=24h&limit=1&query=${encodeURIComponent(query)}`;
    const probes: Array<[id: string, path: string, evidence: string]> = [
      ["F01", issues("is:unresolved"), "Issues arrived in the last 24h"],
      ["F02", events("errors", "project:gremlin-web mechanism:auto.function.react.error_handler"), "The React error handler reported an error in the last 24h"],
      ["F03", events("spans", "span.op:raid"), "A raid trace arrived in the last 24h"],
      ["F04", events("spans", "span.op:ui.webvital.*"), "Web vitals from the live site arrived in the last 24h"],
      ["F05", events("spans", "span.op:[cache.get,cache.put]"), "Cache spans arrived in the last 24h"],
      ["F06", events("spans", "span.op:[queue.process,queue.publish]"), "Queue spans arrived in the last 24h"],
      ["F07", events("spans", "span.op:[gen_ai.chat,gen_ai.execute_tool]"), "Model or tool call spans arrived in the last 24h"],
      ["F08", `${base}/replays/?statsPeriod=24h&per_page=1&query=${encodeURIComponent("count_rage_clicks:>0")}`, "A replay with rage clicks arrived in the last 24h"],
      ["F09", events("logs", ""), "Logs arrived in the last 24h"],
      ["F10", events("tracemetrics", "metric.name:gremlin.attack"), "Custom metrics arrived in the last 24h"],
      ["F11", events("spans", "has:profiler.id"), "Profiled spans arrived in the last 24h"],
      ["F12", issues("issue.category:feedback"), "User feedback arrived in the last 24h"],
      ["F13", events("errors", "flags[new-checkout]:true"), "An error carrying the new-checkout flag arrived in the last 24h"],
      ["F14", `${base}/monitors/inventory-sync/checkins/?per_page=1&statsPeriod=24h`, "The inventory-sync cron checked in during the last 24h"],
      ["F15", `${base}/uptime/`, "An uptime monitor checks the worker every minute"],
      ["F17", `${base}/releases/?per_page=1`, "Releases are registered"],
      ["F18", events("errors", "environment:production"), "Events tagged with the production environment arrived in the last 24h"],
      ["F19", events("errors", "event.type:csp"), "A CSP report arrived in the last 24h"],
      ["F20", events("spans", "project:gremlin-web"), "The browser reached Sentry through the tunnel in the last 24h"],
      ["F26", events("spans", "gen_ai.tool.name:sentry_*"), "The copilot called a Sentry MCP tool in the last 24h"],
      ["F28", `${base}/dashboards/?query=${encodeURIComponent("Gremlin Arena")}`, "The resilience dashboard exists"],
      ["F31", events("tracemetrics", "metric.name:audit.duration_ms"), "A setup audit ran in the last 24h"],
      ["F32", events("tracemetrics", "metric.name:gremlin.drill"), "A drill signal was stored in the last 24h"],
    ];
    const verified = new Map<string, string>();
    const failed = new Set<string>();
    const queue = [...probes];
    // Sentry allows 15 queries at once for the whole org, and a raid may be running too.
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let probe = queue.shift(); probe; probe = queue.shift()) {
        const [id, path, evidence] = probe;
        const result = await sentryFetch(path);
        const data = Array.isArray(result.body) ? result.body : (result.body as { data?: unknown[] } | null)?.data;
        if (!result.ok) failed.add(id);
        else if (Array.isArray(data) && data.length > 0) verified.set(id, evidence);
      }
    }));
    const detectors = await sentryFetch(`${base}/detectors/`);
    if (detectors.ok && JSON.stringify(detectors.body).includes("Gremlin Arena")) verified.set("F16", "The arena has created a monitor in this org");
    if (verified.size) verified.set("F24", "This page was just filled in from Sentry's API");
    const own: string[] = await ctx.runQuery(internal.coverage.ownEvidence, { since: Date.now() - 24 * 60 * 60_000 });
    if (own.includes("F23")) verified.set("F23", "A signed Sentry webhook arrived in the last 24h");
    if (own.includes("F25")) verified.set("F25", "Seer wrote a root cause in the last 24h");
    const checkedAt = Date.now();
    return SENTRY_FEATURES.map((feature) => {
      const evidence = verified.get(feature.id);
      const href = `https://github.com/Anhad-Beri/gremlin-arena/blob/main/${FILES[feature.id] ?? "docs/SENTRY_COVERAGE.md"}`;
      const base = { id: feature.id, name: feature.name, href, checkedAt };
      if (evidence) return { ...base, state: "Verified live", detail: evidence };
      if (failed.has(feature.id)) return { ...base, state: "Could not check", detail: "Sentry did not answer this check. Reload to try again." };
      return { ...base, state: "Implemented in code", detail: "No live evidence in the last 24h." };
    });
  },
});
