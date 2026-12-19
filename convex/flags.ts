import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const rows = await ctx.db.query("flags").collect();
    return rows.filter((row) => !row.expiresAt || row.expiresAt > now);
  },
});

export const get = query({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("flags")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    if (!row) return null;
    if (row.expiresAt && row.expiresAt <= Date.now()) return null;
    return row;
  },
});

export const setChaos = internalMutation({
  args: { key: v.string(), variant: v.string(), ttlMs: v.number() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("flags")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    const patch = {
      variant: args.variant,
      expiresAt: Date.now() + args.ttlMs,
      updatedAt: Date.now(),
    };
    if (existing) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("flags", { key: args.key, ...patch });
  },
});

export const clear = internalMutation({
  args: { key: v.string(), force: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("flags")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    // A re-run may have extended the flag. Only the latest schedule clears it.
    if (!args.force && existing?.expiresAt && existing.expiresAt > Date.now() + 1000) return;
    if (existing) await ctx.db.patch(existing._id, { variant: "off", expiresAt: Date.now(), updatedAt: Date.now() });
  },
});

export const setPublic = mutation({
  args: { key: v.string(), variant: v.string() },
  handler: async (ctx, args) => {
    if (!args.key.startsWith("new-checkout")) throw new Error("Only the checkout flag is public");
    const existing = await ctx.db
      .query("flags")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    const patch = { variant: args.variant, updatedAt: Date.now(), expiresAt: undefined };
    if (existing) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("flags", { key: args.key, variant: args.variant, updatedAt: Date.now() });
  },
});
