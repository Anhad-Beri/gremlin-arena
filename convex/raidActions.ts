"use node";

import { v } from "convex/values";
import { gremlinById } from "../packages/shared/src/gremlins";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";

export const start = internalAction({
  args: {
    raidId: v.id("raids"),
    trace: v.optional(v.object({ sentryTrace: v.optional(v.string()), baggage: v.optional(v.string()) })),
  },
  handler: async (ctx, args) => {
    initSentry();
    try {
      await Sentry.continueTrace(
        { sentryTrace: args.trace?.sentryTrace, baggage: args.trace?.baggage },
        async () => {
          // SENTRY:F03-distributed-trace
          await Sentry.startSpan(
            { name: "raid.run", op: "raid", attributes: { "raid.id": args.raidId } },
            async (span) => {
              const traceId = span.spanContext().traceId;
              const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
              let commanderPlan: string | undefined;
              if (bundle?.raid.mode === "commander" && bundle.raid.goal) {
                commanderPlan = await plan(bundle.raid.goal, bundle.raid.gremlinIds);
              }
              await ctx.runMutation(internal.raids.saveTrace, { raidId: args.raidId, traceId, commanderPlan });
              if (bundle?.raid.gremlinIds.includes("G11")) {
                await ctx.runAction(internal.fixes.resetBlindSpot, { raidId: args.raidId }).catch((error: unknown) => Sentry.captureException(error));
              }
              const runs = bundle?.runs ?? [];
              runs.forEach((run: { _id: import("./_generated/dataModel").Id<"gremlinRuns">; gremlinId: string }, index: number) => {
                const delay = index * 7000;
                void ctx.scheduler.runAfter(delay, internal.gremlinActions.execute, {
                  runId: run._id,
                  raidId: args.raidId,
                  gremlinId: run.gremlinId,
                });
              });
              await ctx.scheduler.runAfter(12_000, internal.detection.poll, { raidId: args.raidId });
            },
          );
        },
      );
    } finally {
      await flushSentry();
    }
  },
});

async function plan(goal: string, ids: string[]) {
  const names = ids.map((id) => `${id} ${gremlinById(id).name}`).join(", ");
  const worker = process.env.WORKER_URL;
  const secret = process.env.WORKER_SHARED_SECRET;
  if (!worker || !secret) return `Commander plan for “${goal}”: ${names}`;
  try {
    const res = await fetch(`${worker}/commander`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ goal, gremlinIds: ids }),
    });
    if (!res.ok) return `Commander plan for “${goal}”: ${names}`;
    const body = (await res.json()) as { plan?: string };
    return body.plan ?? names;
  } catch {
    return `Commander plan for “${goal}”: ${names}`;
  }
}
