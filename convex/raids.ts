import { MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { STANDARD_IDS, gremlinById } from "../packages/shared/src/gremlins";
import { components, internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";

const rateLimiter = new RateLimiter(components.rateLimiter, {
  raidLaunch: { kind: "fixed window", rate: 8, period: 10 * MINUTE },
  anchorSessions: { kind: "fixed window", rate: 6, period: 60 * MINUTE },
  llmCalls: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 12 },
  fixCalls: { kind: "fixed window", rate: 20, period: MINUTE },
  workspaceCalls: { kind: "fixed window", rate: 30, period: MINUTE },
});

export { rateLimiter };

const traceValidator = v.object({
  sentryTrace: v.optional(v.string()),
  baggage: v.optional(v.string()),
});

export const listRecent = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("raids").withIndex("by_createdAt").order("desc").take(12);
  },
});

export const get = query({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    const raid = await ctx.db.get(args.raidId);
    if (!raid) return null;
    const runs = await ctx.db
      .query("gremlinRuns")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .collect();
    const signals = await ctx.db
      .query("sentrySignals")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .collect();
    const messages = await ctx.db
      .query("copilotMessages")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .collect();
    // Newest 200, shown oldest first. A full raid writes more than that.
    const events = await ctx.db
      .query("raidEvents")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .order("desc")
      .take(200);
    return {
      raid,
      runs,
      signals: signals.map(({ raw: _raw, ...signal }) => signal),
      messages,
      events: events.reverse(),
    };
  },
});

export const listRunning = internalQuery({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "running"))
      .take(10);
  },
});

export const active = query({
  args: {},
  handler: async (ctx) => {
    const running = await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "running"))
      .take(1);
    const queued = await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "queued"))
      .take(5);
    return { running: running[0] ?? null, queued };
  },
});

export const create = mutation({
  args: {
    mode: v.union(v.literal("standard"), v.literal("custom"), v.literal("commander")),
    gremlinIds: v.optional(v.array(v.string())),
    goal: v.optional(v.string()),
    trace: v.optional(traceValidator),
  },
  handler: async (ctx, args) => {
    const limit = await rateLimiter.limit(ctx, "raidLaunch");
    if (!limit.ok) throw new Error("Raid rate limit reached. Wait a few minutes and try again.");
    const ids = (args.mode === "standard" ? STANDARD_IDS : (args.gremlinIds ?? [])).filter(Boolean);
    if (ids.length === 0) throw new Error("Pick at least one gremlin");
    for (const id of ids) gremlinById(id);
    const running = await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "running"))
      .take(1);
    const status = running.length > 0 ? "queued" : "running";
    const raidId = await ctx.db.insert("raids", {
      status,
      mode: args.mode,
      gremlinIds: ids,
      goal: args.goal,
      createdAt: Date.now(),
      startedAt: status === "running" ? Date.now() : undefined,
    });
    for (const gremlinId of ids) {
      await ctx.db.insert("gremlinRuns", { raidId, gremlinId, state: "queued" });
    }
    if (status === "running") {
      await ctx.scheduler.runAfter(0, internal.raidActions.start, { raidId, trace: args.trace });
    }
    return raidId;
  },
});

export const saveTrace = internalMutation({
  args: { raidId: v.id("raids"), traceId: v.string(), commanderPlan: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.raidId, {
      traceId: args.traceId,
      commanderPlan: args.commanderPlan,
      status: "running",
      startedAt: Date.now(),
    });
  },
});

// A raid has one poll chain. A second caller inside the lease stops instead of starting another chain.
export const claimPoll = internalMutation({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    const raid = await ctx.db.get(args.raidId);
    if (!raid) return false;
    if (raid.lastPolledAt && Date.now() - raid.lastPolledAt < 8_000) return false;
    await ctx.db.patch(args.raidId, { lastPolledAt: Date.now() });
    return true;
  },
});

export const reopen = internalMutation({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.raidId, { status: "running", endedAt: undefined, score: undefined });
  },
});

export const promoteNext = internalMutation({
  args: {},
  handler: async (ctx) => {
    const running = await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "running"))
      .take(1);
    if (running.length > 0) return null;
    const queued = await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "queued"))
      .take(5);
    const next = queued.sort((a, b) => a.createdAt - b.createdAt)[0];
    if (!next) return null;
    await ctx.db.patch(next._id, { status: "running", startedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.raidActions.start, { raidId: next._id });
    return next._id;
  },
});
