"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry } from "./lib/sentry";
import { sentryFetch, sentryOrg } from "./lib/sentryApi";
import { SENTRY_PROJECTS } from "../packages/shared/src/projects";

const FIXES: Record<string, { name: string; project: string; aggregate: string }> = {
  G11: { name: "checkout.total_mismatch", project: SENTRY_PROJECTS.worker, aggregate: "sum(checkout.total_mismatch)" },
  G07: { name: "shopbot.tokens", project: SENTRY_PROJECTS.worker, aggregate: "sum(shopbot.tokens)" },
  G02: { name: "pricing p95", project: SENTRY_PROJECTS.worker, aggregate: "p95(span.duration)" },
  G12: { name: "inventory-sync", project: SENTRY_PROJECTS.worker, aggregate: "cron" },
};

export const apply = action({
  args: { runId: v.id("gremlinRuns"), gremlinId: v.string(), raidId: v.id("raids") },
  handler: async (ctx, args) => {
    initSentry();
    try {
      // SENTRY:F16-alerts
      const spec = FIXES[args.gremlinId];
      if (!spec) return { ok: false, detail: "No automatic fix for this gremlin" };
      const org = sentryOrg();
      const created = await sentryFetch(`/api/0/organizations/${org}/alert-rules/`, {
        method: "POST",
        body: JSON.stringify({
          name: `Gremlin Arena ${spec.name}`,
          dataset: "events",
          aggregate: spec.aggregate,
          query: spec.name,
          timeWindow: 5,
          thresholdType: 0,
          projects: [spec.project],
          triggers: [{ label: "critical", alertThreshold: 0, actions: [] }],
        }),
      });
      const detail = created.ok ? `Created ${spec.name}` : `Sentry API ${created.status}`;
      await ctx.runMutation(internal.runState.setState, {
        runId: args.runId,
        state: "landed",
        fixAppliedAt: Date.now(),
        fixSuggestion: detail,
      });
      await ctx.runMutation(internal.coverage.mark, { featureId: "F16", raidId: args.raidId });
      return { ok: created.ok, detail };
    } finally {
      await flushSentry();
    }
  },
});

export const rerun = action({
  args: { runId: v.id("gremlinRuns"), raidId: v.id("raids"), gremlinId: v.string() },
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.raids.reopen, { raidId: args.raidId });
    await ctx.scheduler.runAfter(0, internal.gremlinActions.rerun, args);
    return { ok: true };
  },
});
