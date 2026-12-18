import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

export const saveOrder = internalMutation({
  args: {
    visitorId: v.string(),
    slug: v.string(),
    qty: v.number(),
    priceCents: v.number(),
    total: v.number(),
    expectedTotal: v.number(),
    traceId: v.optional(v.string()),
    raidId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("orders", {
      visitorId: args.visitorId,
      items: [{ slug: args.slug, qty: args.qty, priceCents: args.priceCents }],
      total: args.total,
      expectedTotal: args.expectedTotal,
      status: args.total === args.expectedTotal ? "paid" : "mismatch",
      traceId: args.traceId,
      raidId: args.raidId,
      createdAt: Date.now(),
    });
  },
});
