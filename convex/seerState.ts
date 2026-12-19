import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";

export const existing = internalQuery({
  args: { gremlinRunId: v.id("gremlinRuns") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("seerRuns")
      .withIndex("by_run", (q) => q.eq("gremlinRunId", args.gremlinRunId))
      .unique();
  },
});

export const byIssue = internalQuery({
  args: { issueId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db.query("seerRuns").withIndex("by_issue", (q) => q.eq("issueId", args.issueId)).order("desc").first();
  },
});

export const upsert = internalMutation({
  args: {
    gremlinRunId: v.id("gremlinRuns"),
    issueId: v.string(),
    status: v.string(),
    rootCause: v.optional(v.string()),
    solution: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("seerRuns")
      .withIndex("by_run", (q) => q.eq("gremlinRunId", args.gremlinRunId))
      .unique();
    const patch = {
      issueId: args.issueId,
      status: args.status,
      rootCause: args.rootCause,
      solution: args.solution,
      updatedAt: Date.now(),
    };
    if (existing) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("seerRuns", { gremlinRunId: args.gremlinRunId, ...patch });
  },
});

export const attach = internalMutation({
  args: { gremlinRunId: v.id("gremlinRuns"), rootCause: v.optional(v.string()), status: v.string() },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.gremlinRunId);
    if (!run) return;
    await ctx.db.patch(args.gremlinRunId, {
      evidence: { ...run.evidence, seerStatus: args.status.slice(0, 300), ...(args.rootCause ? { seerRootCause: args.rootCause.slice(0, 1000) } : {}) },
    });
  },
});

// The poll and the webhook can both bring the answer. Only the first one writes it.
async function explain(ctx: MutationCtx, gremlinRunId: Id<"gremlinRuns">, issueId: string, cause: string, how: string) {
  const row = await ctx.db.query("seerRuns").withIndex("by_run", (q) => q.eq("gremlinRunId", gremlinRunId)).unique();
  const run = await ctx.db.get(gremlinRunId);
  if (!row || !run || row.rootCause) return;
  await ctx.db.patch(row._id, { status: "root_cause_completed", rootCause: cause, updatedAt: Date.now() });
  await ctx.db.patch(run._id, { evidence: { ...run.evidence, seerRootCause: cause.slice(0, 1000), seerStatus: how } });
  await ctx.db.insert("raidEvents", {
    raidId: run.raidId,
    gremlinRunId,
    ts: Date.now(),
    actor: "sentry",
    step: "explained",
    message: `Seer explained ${run.gremlinId}: ${cause.slice(0, 200)}`,
    featureId: "F25",
  });
  const coverage = await ctx.db.query("coverage").withIndex("by_feature", (q) => q.eq("featureId", "F25")).unique();
  if (coverage) await ctx.db.patch(coverage._id, { lastVerifiedAt: Date.now(), raidId: run.raidId });
  else await ctx.db.insert("coverage", { featureId: "F25", lastVerifiedAt: Date.now(), raidId: run.raidId });
}

export const finish = internalMutation({
  args: { gremlinRunId: v.id("gremlinRuns"), issueId: v.string(), cause: v.string(), how: v.string() },
  handler: async (ctx, args) => explain(ctx, args.gremlinRunId, args.issueId, args.cause, args.how),
});

export const fromWebhook = internalMutation({
  args: { issueId: v.string(), action: v.string(), cause: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("seerRuns").withIndex("by_issue", (q) => q.eq("issueId", args.issueId)).order("desc").take(5);
    for (const row of rows) {
      if (row.rootCause || Date.now() - row.updatedAt > 10 * 60_000) continue;
      if (args.cause) await explain(ctx, row.gremlinRunId, args.issueId, args.cause, "Written by Seer, delivered by webhook");
      else await ctx.db.patch(row._id, { status: args.action, updatedAt: Date.now() });
    }
  },
});
