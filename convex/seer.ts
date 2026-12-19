"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { sentryFetch, sentryOrg } from "./lib/sentryApi";
import { readAutofix } from "../packages/shared/src/seer";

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
        // Seer may have explained this issue in an earlier raid. Show that instead of paying for the same answer again.
        const earlier = readAutofix((await sentryFetch(`/api/0/organizations/${org}/issues/${args.issueId}/autofix/`)).body);
        if (earlier.cause) {
          await ctx.runMutation(internal.seerState.finish, { gremlinRunId: args.gremlinRunId, issueId: args.issueId, cause: earlier.cause, how: "Written by Seer for this issue in an earlier raid" });
          return;
        }
        const started = await sentryFetch(`/api/0/organizations/${org}/issues/${args.issueId}/autofix/`, {
          method: "POST",
          body: JSON.stringify({ step: "root_cause", stopping_point: "root_cause" }),
        });
        const reason = started.ok
          ? undefined
          : started.status === 409
            ? "Seer could not start: connect a GitHub repository to this Sentry project first."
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
      const seer = readAutofix(state.body);
      const attempt = args.attempt ?? 0;
      if (seer.cause) {
        await ctx.runMutation(internal.seerState.finish, { gremlinRunId: args.gremlinRunId, issueId: args.issueId, cause: seer.cause, how: "Written by Seer" });
        return;
      }
      const over = seer.status === "completed" || seer.status === "error" || attempt >= 20;
      if (!over) {
        await ctx.scheduler.runAfter(15_000, internal.seer.poll, { ...args, attempt: attempt + 1 });
        return;
      }
      const row = await ctx.runQuery(internal.seerState.existing, { gremlinRunId: args.gremlinRunId });
      if (row?.rootCause) return;
      await ctx.runMutation(internal.seerState.upsert, { gremlinRunId: args.gremlinRunId, issueId: args.issueId, status: seer.status ?? "timed_out" });
      await ctx.runMutation(internal.seerState.attach, {
        gremlinRunId: args.gremlinRunId,
        status: `Seer stopped without a root cause (${seer.failure ?? seer.status ?? `HTTP ${state.status}`}).`,
      });
    } finally {
      await flushSentry();
    }
  },
});
