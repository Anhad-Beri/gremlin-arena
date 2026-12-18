import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";

export const append = internalMutation({
  args: {
    raidId: v.id("raids"),
    gremlinRunId: v.optional(v.id("gremlinRuns")),
    actor: v.string(),
    step: v.string(),
    message: v.string(),
    featureId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("raidEvents", { ...args, ts: Date.now() });
  },
});

export const list = query({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("raidEvents")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .take(200);
  },
});
