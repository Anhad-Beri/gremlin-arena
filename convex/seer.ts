"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { asRecord, sentryFetch, sentryOrg } from "./lib/sentryApi";

export const trigger = internalAction({
  args: { gremlinRunId: v.id("gremlinRuns"), issueId: v.string(), raidId: v.optional(v.id("raids")) },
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
          body: JSON.stringify({ step: "root_cause", stopping_point: "root_cause" }),
        });
        const reason = started.ok
          ? undefined
          : started.status === 409
            ? "Seer could not start: connect GitHub to this Sentry org first."
            : `Seer did not start: HTTP ${started.status} ${JSON.stringify(started.body).slice(0, 180)}`;
        await ctx.runMutation(internal.seerState.upsert, {
          gremlinRunId: args.gremlinRunId,
          issueId: args.issueId,
          status: started.ok ? "running" : `http_${started.status}`,
        });
        if (args.raidId) {
          await ctx.runMutation(internal.events.append, {
            raidId: args.raidId,
            gremlinRunId: args.gremlinRunId,
            actor: "sentry",
            step: "seer",
            message: started.ok ? `Seer: root cause analysis started for issue ${args.issueId}` : reason ?? "Seer did not start",
            featureId: "F25",
          });
        }
        if (!started.ok) {
          await ctx.runMutation(internal.seerState.attach, { gremlinRunId: args.gremlinRunId, status: reason ?? "Seer did not start" });
        }
        if (started.ok) await ctx.scheduler.runAfter(15_000, internal.seer.poll, { gremlinRunId: args.gremlinRunId, issueId: args.issueId, raidId: args.raidId });
      });
    } finally {
      await flushSentry();
    }
  },
});

export const poll = internalAction({
  args: { gremlinRunId: v.id("gremlinRuns"), issueId: v.string(), attempt: v.optional(v.number()), raidId: v.optional(v.id("raids")) },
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
        status: text ? "root_cause_completed" : attempt >= 8 ? "timed_out" : "polling",
        rootCause: text,
      });
      if (text) {
        await ctx.runMutation(internal.seerState.attach, { gremlinRunId: args.gremlinRunId, rootCause: text, status: "completed" });
        await ctx.runMutation(internal.coverage.mark, { featureId: "F25" });
        if (args.raidId) {
          await ctx.runMutation(internal.events.append, {
            raidId: args.raidId,
            gremlinRunId: args.gremlinRunId,
            actor: "sentry",
            step: "explained",
            message: `Seer: root cause written for issue ${args.issueId}`,
            featureId: "F25",
          });
        }
      } else if (attempt < 8) {
        await ctx.scheduler.runAfter(15_000, internal.seer.poll, { ...args, attempt: attempt + 1 });
      } else if (args.raidId) {
        await ctx.runMutation(internal.seerState.attach, {
          gremlinRunId: args.gremlinRunId,
          status: `Seer did not return a root cause in time. Last HTTP ${state.status}.`,
        });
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
    if (args.cause) await ctx.runMutation(internal.seerState.attach, { gremlinRunId: row.gremlinRunId, rootCause: args.cause, status: "completed" });
  },
});

function extractCause(body: unknown): string | undefined {
  const record = asRecord(body);
  if (!record) return undefined;
  const direct = record.cause;
  if (typeof direct === "string" && direct.trim()) return direct;
  const autofix = asRecord(record.autofix);
  const root = asRecord(record.root_cause) ?? asRecord(autofix?.root_cause) ?? asRecord(autofix?.rootCause);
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
