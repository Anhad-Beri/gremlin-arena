"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry } from "./lib/sentry";
import { sentryFetch, sentryOrg } from "./lib/sentryApi";
import { SENTRY_PROJECTS } from "../packages/shared/src/projects";

const FIXES: Record<string, { name: string; project: string; aggregate: string; query: string; dataset: string; eventTypes: string[] }> = {
  G11: {
    name: "checkout.total_mismatch",
    project: SENTRY_PROJECTS.worker,
    aggregate: "sum(value,checkout.total_mismatch,counter,-)",
    query: "",
    dataset: "events_analytics_platform",
    eventTypes: ["trace_item_metric"],
  },
  G07: {
    name: "shopbot.tokens",
    project: SENTRY_PROJECTS.worker,
    aggregate: "sum(value,shopbot.tokens,counter,-)",
    query: "",
    dataset: "events_analytics_platform",
    eventTypes: ["trace_item_metric"],
  },
  G02: {
    name: "pricing p95",
    project: SENTRY_PROJECTS.worker,
    aggregate: "p95(span.duration)",
    query: "span.description:gremlin.molasses",
    dataset: "events_analytics_platform",
    eventTypes: ["trace_item_span"],
  },
};

function detectorBody(spec: (typeof FIXES)[string]) {
  return {
    name: `Gremlin Arena ${spec.name}`,
    type: "metric_issue",
    description: `Created by Gremlin Arena for ${spec.name}`,
    dataSources: [{
      queryType: 1,
      dataset: spec.dataset,
      environment: null,
      eventTypes: spec.eventTypes,
      aggregate: spec.aggregate,
      query: spec.query,
      timeWindow: 300,
    }],
    config: { detectionType: "static", thresholdPeriod: 1 },
    conditionGroup: {
      logicType: "any",
      conditions: [
        { type: "gt", comparison: spec.name === "pricing p95" ? 3000 : 0, conditionResult: 75 },
        { type: "lte", comparison: spec.name === "pricing p95" ? 3000 : 0, conditionResult: 0 },
      ],
    },
  };
}

export const apply = action({
  args: { runId: v.id("gremlinRuns"), gremlinId: v.string(), raidId: v.id("raids") },
  handler: async (ctx, args) => {
    initSentry();
    try {
      // SENTRY:F16-alerts
      const spec = FIXES[args.gremlinId];
      if (!spec) {
        return { ok: false, detail: "No automatic Sentry fix exists for this gremlin.", url: null as string | null };
      }
      const org = sentryOrg();
      const existing = await sentryFetch(`/api/0/organizations/${org}/detectors/`);
      const rows = Array.isArray(existing.body) ? existing.body as Array<{ id?: string; name?: string }> : [];
      const found = rows.find((row) => String(row.name ?? "").includes(spec.name));
      let id = found?.id ? String(found.id) : "";
      let detail = "";
      if (id) {
        detail = `Monitor already exists for ${spec.name}`;
      } else {
        const created = await sentryFetch(`/api/0/organizations/${org}/projects/${spec.project}/detectors/`, {
          method: "POST",
          body: JSON.stringify(detectorBody(spec)),
        });
        const body = created.body && typeof created.body === "object" ? created.body as { id?: string } : {};
        if (!created.ok || !body.id) {
          const reason = typeof created.body === "string" ? created.body : JSON.stringify(created.body).slice(0, 280);
          return { ok: false, detail: `Sentry detector API ${created.status}: ${reason}`, url: null as string | null };
        }
        id = String(body.id);
        detail = `Created monitor ${spec.name}`;
      }
      const url = `https://${org}.sentry.io/monitors/${id}/`;
      await ctx.runMutation(internal.runState.setState, {
        runId: args.runId,
        state: "blind_spot",
        fixAppliedAt: Date.now(),
        fixSuggestion: detail,
        evidence: { fixUrl: url, detail },
      });
      await ctx.runMutation(internal.events.append, {
        raidId: args.raidId,
        gremlinRunId: args.runId,
        actor: "arena",
        step: "fix",
        message: `${detail}. ${url}`,
        featureId: "F16",
      });
      await ctx.runMutation(internal.coverage.mark, { featureId: "F16", raidId: args.raidId });
      return { ok: true, detail, url };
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
