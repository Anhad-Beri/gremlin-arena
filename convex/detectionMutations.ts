import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

export const record = internalMutation({
  args: {
    raidId: v.optional(v.id("raids")),
    gremlinId: v.string(),
    summary: v.string(),
    sentryIssueId: v.optional(v.string()),
    traceId: v.optional(v.string()),
    source: v.optional(v.union(v.literal("webhook"), v.literal("poll"))),
    resource: v.optional(v.string()),
    requestId: v.optional(v.string()),
    raw: v.optional(v.string()),
    // Comes from an event tag, so it may not be a real raid id.
    raidTag: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.requestId) {
      const dup = await ctx.db
        .query("sentrySignals")
        .withIndex("by_requestId", (q) => q.eq("requestId", args.requestId))
        .unique();
      if (dup) return dup._id;
    }
    return await ctx.db.insert("sentrySignals", {
      source: args.source ?? "poll",
      resource: args.resource ?? "poll",
      raidId: args.raidId ?? (args.raidTag ? ctx.db.normalizeId("raids", args.raidTag) ?? undefined : undefined),
      gremlinId: args.gremlinId,
      summary: args.summary.slice(0, 300),
      sentryIssueId: args.sentryIssueId,
      traceId: args.traceId,
      receivedAt: Date.now(),
      requestId: args.requestId,
      raw: args.raw?.slice(0, 2000),
    });
  },
});

export const getSignal = internalQuery({
  args: { signalId: v.id("sentrySignals") },
  handler: async (ctx, args) => ctx.db.get(args.signalId),
});
