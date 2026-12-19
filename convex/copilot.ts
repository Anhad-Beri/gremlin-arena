import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { copilotToolValidator } from "./schema";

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

export const replaceLast = internalMutation({
  args: { raidId: v.id("raids"), body: v.string(), tools: v.optional(v.array(copilotToolValidator)) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("copilotMessages").withIndex("by_raid", (q) => q.eq("raidId", args.raidId)).collect();
    const last = rows.filter((row) => row.role === "assistant").at(-1);
    if (last) await ctx.db.patch(last._id, { body: args.body.slice(0, 4000), tools: args.tools });
    else await ctx.db.insert("copilotMessages", { raidId: args.raidId, role: "assistant", body: args.body.slice(0, 4000), tools: args.tools, createdAt: Date.now() });
  },
});
