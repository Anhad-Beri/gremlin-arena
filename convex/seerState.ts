import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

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
    const rows = await ctx.db.query("seerRuns").collect();
    return rows.find((row) => row.issueId === args.issueId) ?? null;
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
