import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { rateLimiter } from "./raids";

export const record = internalMutation({
  args: {
    raidId: v.optional(v.id("raids")),
    workspaceId: v.optional(v.id("workspaces")),
    gremlinRunId: v.optional(v.id("gremlinRuns")),
    key: v.string(),
    title: v.string(),
    change: v.union(v.literal("created"), v.literal("enabled"), v.literal("scrubbing")),
    project: v.string(),
    detectorId: v.optional(v.string()),
    workflowId: v.optional(v.string()),
    previous: v.optional(v.string()),
    url: v.string(),
  },
  handler: async (ctx, args) => ctx.db.insert("fixes", { ...args, status: "applied", createdAt: Date.now() }),
});

export const get = internalQuery({
  args: { fixId: v.id("fixes") },
  handler: async (ctx, args) => ctx.db.get(args.fixId),
});

export const markUndone = internalMutation({
  args: { fixId: v.id("fixes") },
  handler: async (ctx, args) => ctx.db.patch(args.fixId, { status: "undone", undoneAt: Date.now() }),
});

// A new raid removed this monitor, so its earlier fixes have nothing left to undo. Returns the alerts to remove with it.
export const retireDetector = internalMutation({
  args: { detectorId: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("fixes").withIndex("by_detector", (q) => q.eq("detectorId", args.detectorId)).collect();
    const open = rows.filter((row) => row.status === "applied");
    for (const row of open) await ctx.db.patch(row._id, { status: "undone", undoneAt: Date.now() });
    return open.flatMap((row) => (row.workflowId ? [row.workflowId] : []));
  },
});

export const limit = internalMutation({
  args: {},
  handler: async (ctx) => {
    const result = await rateLimiter.limit(ctx, "fixCalls");
    if (!result.ok) throw new Error("Too many fix requests. Wait a minute and try again.");
  },
});

export const listForRaid = query({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("fixes").withIndex("by_raid", (q) => q.eq("raidId", args.raidId)).collect();
    return rows.map((row) => ({ id: row._id, key: row.key, title: row.title, change: row.change, url: row.url, status: row.status }));
  },
});
