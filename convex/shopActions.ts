"use node";

import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action } from "./_generated/server";
import { flushSentry, initSentry, outgoingTraceHeaders, Sentry } from "./lib/sentry";

export const checkout = action({
  args: {
    visitorId: v.string(),
    slug: v.string(),
    qty: v.number(),
    raidId: v.optional(v.string()),
    trace: v.optional(v.object({ sentryTrace: v.optional(v.string()), baggage: v.optional(v.string()) })),
  },
  handler: async (ctx, args): Promise<{ orderId: Id<"orders">; total: number; expectedTotal: number }> => {
    initSentry();
    try {
      return await Sentry.continueTrace({ sentryTrace: args.trace?.sentryTrace, baggage: args.trace?.baggage }, async () => {
        // SENTRY:F03-distributed-trace
        return await Sentry.startSpan({ name: "convex.action shop.checkout", op: "function.convex" }, async () => {
          const worker = process.env.WORKER_URL ?? "http://localhost:8787";
          const secret = process.env.WORKER_SHARED_SECRET ?? "";
          const res = await fetch(`${worker}/api/price`, {
            method: "POST",
            headers: { ...outgoingTraceHeaders(args.trace), authorization: `Bearer ${secret}` },
            body: JSON.stringify({ slug: args.slug, qty: args.qty, raidId: args.raidId }),
          });
          const quote = (await res.json()) as { total: number; expectedTotal: number; priceCents: number };
          const orderId: Id<"orders"> = await ctx.runMutation(internal.shopWrites.saveOrder, {
            visitorId: args.visitorId,
            slug: args.slug,
            qty: args.qty,
            priceCents: quote.priceCents,
            total: quote.total,
            expectedTotal: quote.expectedTotal,
            traceId: Sentry.getTraceData()["sentry-trace"],
            raidId: args.raidId,
          });
          const headers = outgoingTraceHeaders();
          await ctx.runMutation(api.fulfillment.enqueue, {
            orderId,
            trace: { sentryTrace: headers["sentry-trace"], baggage: headers.baggage },
          });
          await ctx.scheduler.runAfter(0, internal.fulfillmentNode.publishSpan, { orderId });
          return { orderId, total: quote.total, expectedTotal: quote.expectedTotal };
        });
      });
    } finally {
      await flushSentry();
    }
  },
});

export const probeTrace = action({
  args: { trace: v.optional(v.object({ sentryTrace: v.optional(v.string()), baggage: v.optional(v.string()) })) },
  handler: async (_ctx, args) => {
    initSentry();
    try {
      return await Sentry.continueTrace({ sentryTrace: args.trace?.sentryTrace, baggage: args.trace?.baggage }, async () => {
        return await Sentry.startSpan({ name: "convex.action probe", op: "function.convex" }, async () => {
          const worker = process.env.WORKER_URL ?? "http://localhost:8787";
          const res = await fetch(`${worker}/healthz`, { headers: outgoingTraceHeaders(args.trace) });
          return { ok: res.ok, status: res.status, trace: Sentry.getTraceData()["sentry-trace"] };
        });
      });
    } finally {
      await flushSentry();
    }
  },
});
