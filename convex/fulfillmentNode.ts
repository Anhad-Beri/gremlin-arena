"use node";

import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { Sentry, flushSentry, initSentry } from "./lib/sentry";

export const process = internalAction({
  args: { jobId: v.id("fulfillmentJobs") },
  handler: async (ctx, args) => {
    initSentry();
    try {
      const job = await ctx.runQuery(internal.fulfillment.job, { jobId: args.jobId });
      if (!job) return;
      const clogged = await ctx.runQuery(api.flags.get, { key: "chaos:G05" });
      if (clogged?.variant === "on") await new Promise((resolve) => setTimeout(resolve, 4000));
      const receiveLatency = Date.now() - job.enqueuedAt;
      await Sentry.continueTrace({ sentryTrace: job.trace?.sentryTrace, baggage: job.trace?.baggage }, async () => {
        // SENTRY:F06-queues
        await Sentry.startSpan(
          {
            name: "queue.process fulfillment",
            op: "queue.process",
            attributes: {
              "messaging.destination.name": "fulfillment",
              "messaging.message.id": args.jobId,
              "messaging.message.receive.latency": receiveLatency,
              "messaging.message.retry.count": 0,
              ...(job.raidId ? { raid_id: job.raidId, gremlin_id: "G05" } : {}),
            },
          },
          async () => {
            await ctx.runMutation(internal.fulfillment.markStarted, { jobId: args.jobId });
          },
        );
      });
    } finally {
      await flushSentry();
    }
  },
});

export const publishSpan = internalAction({
  args: { orderId: v.string() },
  handler: async (_ctx, args) => {
    initSentry();
    try {
      // SENTRY:F06-queues
      Sentry.startSpan(
        {
          name: "queue.publish fulfillment",
          op: "queue.publish",
          attributes: { "messaging.destination.name": "fulfillment", "messaging.message.id": args.orderId },
        },
        () => undefined,
      );
    } finally {
      await flushSentry();
    }
  },
});
