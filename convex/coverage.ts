import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";

export const list = query({
  args: {},
  handler: async (ctx) => ctx.db.query("coverage").collect(),
});

export const mark = internalMutation({
  args: { featureId: v.string(), raidId: v.optional(v.id("raids")) },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("coverage")
      .withIndex("by_feature", (q) => q.eq("featureId", args.featureId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { lastVerifiedAt: Date.now(), raidId: args.raidId });
    } else {
      await ctx.db.insert("coverage", { featureId: args.featureId, lastVerifiedAt: Date.now(), raidId: args.raidId });
    }
  },
});
