import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const products = query({
  args: {},
  handler: async (ctx) => ctx.db.query("products").collect(),
});

export const product = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("products")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
  },
});

export const reviews = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("reviews")
      .withIndex("by_product", (q) => q.eq("productSlug", args.slug))
      .collect();
  },
});

export const cart = query({
  args: { visitorId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("carts")
      .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
      .unique();
  },
});

export const addToCart = mutation({
  args: { visitorId: v.string(), slug: v.string(), qty: v.number() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("carts")
      .withIndex("by_visitor", (q) => q.eq("visitorId", args.visitorId))
      .unique();
    const items = existing?.items ?? [];
    const next = items.filter((item) => item.slug !== args.slug);
    next.push({ slug: args.slug, qty: args.qty });
    if (existing) await ctx.db.patch(existing._id, { items: next });
    else await ctx.db.insert("carts", { visitorId: args.visitorId, items: next });
  },
});

export const addReview = mutation({
  args: { slug: v.string(), author: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    const body = args.body.slice(0, 500);
    await ctx.db.insert("reviews", { productSlug: args.slug, author: args.author.slice(0, 40), body, createdAt: Date.now() });
  },
});

export const recentOrders = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("orders").order("desc").take(8);
  },
});
