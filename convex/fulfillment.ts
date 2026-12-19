import { Workpool } from "@convex-dev/workpool";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation } from "./_generated/server";

const traceValidator = v.object({
  sentryTrace: v.optional(v.string()),
  baggage: v.optional(v.string()),
});

export const pool = new Workpool(components.workpool, { maxParallelism: 2 });

export const enqueue = mutation({
  args: { orderId: v.id("orders"), trace: v.optional(traceValidator) },
  handler: async (ctx, args) => {
    const jobId = await ctx.db.insert("fulfillmentJobs", {
      orderId: args.orderId,
      status: "queued",
      enqueuedAt: Date.now(),
      trace: args.trace,
    });
    await pool.enqueueAction(ctx, internal.fulfillmentNode.process, { jobId });
    return jobId;
  },
});

// Queue Clog: more jobs than the slow consumer can keep up with, so the later ones wait.
export const flood = internalMutation({
  args: { raidId: v.id("raids"), trace: v.optional(traceValidator) },
  handler: async (ctx, args) => {
    for (let i = 0; i < 6; i++) {
      const jobId = await ctx.db.insert("fulfillmentJobs", { raidId: args.raidId, status: "queued", enqueuedAt: Date.now(), trace: args.trace });
      await pool.enqueueAction(ctx, internal.fulfillmentNode.process, { jobId });
    }
  },
});

export const job = internalQuery({
  args: { jobId: v.id("fulfillmentJobs") },
  handler: async (ctx, args) => ctx.db.get(args.jobId),
});

export const markStarted = internalMutation({
  args: { jobId: v.id("fulfillmentJobs") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.jobId, { status: "done", startedAt: Date.now() });
  },
});
