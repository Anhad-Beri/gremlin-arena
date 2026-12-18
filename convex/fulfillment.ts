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
