import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";

export const list = query({
  args: {},
  handler: async (ctx) => ctx.db.query("coverage").collect(),
});

// Features only our own backend can vouch for, because Sentry's API does not show them.
export const ownEvidence = internalQuery({
  args: { since: v.number() },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("coverage").collect();
    return rows.filter((row) => ["F23", "F25"].includes(row.featureId) && row.lastVerifiedAt >= args.since).map((row) => row.featureId);
  },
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
