"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { asRecord, sentryFetch, sentryOrg } from "./lib/sentryApi";

export const trigger = internalAction({
  args: { gremlinRunId: v.id("gremlinRuns"), issueId: v.string() },
  handler: async (ctx, args) => {
    initSentry();
    try {
      const existing = await ctx.runQuery(internal.seerState.existing, { gremlinRunId: args.gremlinRunId });
      if (existing) return;
      await ctx.runMutation(internal.seerState.upsert, { gremlinRunId: args.gremlinRunId, issueId: args.issueId, status: "started" });
      // SENTRY:F25-seer — stop at root cause so a demo raid does not open pull requests
      await Sentry.startSpan({ name: "seer.trigger", op: "seer.trigger", attributes: { "gremlin.run": args.gremlinRunId } }, async () => {
        const org = sentryOrg();
        const started = await sentryFetch(`/api/0/organizations/${org}/issues/${args.issueId}/autofix/`, {
          method: "POST",
          body: JSON.stringify({ stopping_point: "root_cause" }),
        });
        await ctx.runMutation(internal.seerState.upsert, {
          gremlinRunId: args.gremlinRunId,
          issueId: args.issueId,
          status: started.ok ? "running" : `http_${started.status}`,
          rootCause: started.ok ? undefined : "Seer did not start. Check the auth token scope (event:write) and the Seer wallet.",
        });
        if (started.ok) await ctx.scheduler.runAfter(15_000, internal.seer.poll, args);
      });
    } finally {
      await flushSentry();
    }
  },
});

export const poll = internalAction({
  args: { gremlinRunId: v.id("gremlinRuns"), issueId: v.string(), attempt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    initSentry();
    try {
      const org = sentryOrg();
      const state = await sentryFetch(`/api/0/organizations/${org}/issues/${args.issueId}/autofix/`);
      const text = extractCause(state.body);
      const attempt = args.attempt ?? 0;
      await ctx.runMutation(internal.seerState.upsert, {
        gremlinRunId: args.gremlinRunId,
        issueId: args.issueId,
        status: text ? "root_cause_completed" : attempt >= 5 ? "timed_out" : "polling",
        rootCause: text,
      });
      if (text) {
        await ctx.runMutation(internal.seerState.attach, { gremlinRunId: args.gremlinRunId, rootCause: text });
        await ctx.runMutation(internal.coverage.mark, { featureId: "F25" });
      } else if (attempt < 5) {
        await ctx.scheduler.runAfter(20_000, internal.seer.poll, { ...args, attempt: attempt + 1 });
      }
    } finally {
      await flushSentry();
    }
  },
});

export const applyWebhook = internalAction({
  args: { issueId: v.string(), action: v.string(), cause: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const row = await ctx.runQuery(internal.seerState.byIssue, { issueId: args.issueId });
    if (!row) return;
    await ctx.runMutation(internal.seerState.upsert, {
      gremlinRunId: row.gremlinRunId,
      issueId: args.issueId,
      status: args.action,
      rootCause: args.cause ?? row.rootCause,
    });
    if (args.cause) await ctx.runMutation(internal.seerState.attach, { gremlinRunId: row.gremlinRunId, rootCause: args.cause });
  },
});

function extractCause(body: unknown): string | undefined {
  const record = asRecord(body);
  if (!record) return undefined;
  const direct = record.cause;
  if (typeof direct === "string" && direct.trim()) return direct;
  const root = asRecord(record.root_cause) ?? asRecord(asRecord(record.autofix)?.root_cause);
  const line = root?.one_line_description ?? root?.cause ?? root?.headline;
  if (typeof line === "string" && line.trim()) return line;
  const steps = record.steps;
  if (Array.isArray(steps)) {
    for (const step of steps) {
      const found = extractCause(step);
      if (found) return found;
    }
  }
  return undefined;
}
