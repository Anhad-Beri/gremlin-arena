import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";

export const list = query({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("copilotMessages")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .collect();
  },
});

export const add = internalMutation({
  args: { raidId: v.id("raids"), role: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.insert("copilotMessages", { raidId: args.raidId, role: args.role, body: args.body.slice(0, 4000), createdAt: Date.now() });
  },
});
