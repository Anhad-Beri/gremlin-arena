"use node";

import { v } from "convex/values";
import { gremlinById, windowFor } from "../packages/shared/src/gremlins";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, outgoingTraceHeaders, Sentry, tagGremlin } from "./lib/sentry";

const CHAOS: Record<string, string> = {
  G02: "chaos:G02",
  G03: "chaos:G03",
  G04: "chaos:G04",
  G05: "chaos:G05",
  G08: "chaos:G08",
  G11: "chaos:G11",
  G12: "chaos:G12",
  G13: "chaos:G13",
  G14: "new-checkout",
  G15: "chaos:G15",
};

export const execute = internalAction({
  args: { runId: v.id("gremlinRuns"), raidId: v.id("raids"), gremlinId: v.string() },
  handler: async (ctx, args) => {
    initSentry();
    const def = gremlinById(args.gremlinId);
    const launchedAt = Date.now();
    await ctx.runMutation(internal.runState.setState, { runId: args.runId, state: "attacking", launchedAt });
    await ctx.runMutation(internal.events.append, {
      raidId: args.raidId,
      gremlinRunId: args.runId,
      actor: "gremlin",
      step: "arming",
      message: `${def.name} arming against ${def.attack}`,
    });
    const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
    const windowMs = windowFor(def, Boolean(bundle?.runs.find((run) => run._id === args.runId)?.fixAppliedAt));
    const chaosKey = CHAOS[args.gremlinId];
    if (chaosKey) {
      await ctx.runMutation(internal.flags.setChaos, {
        key: chaosKey,
        variant: args.gremlinId === "G14" ? "buggy" : "on",
        ttlMs: windowMs,
      });
      await ctx.scheduler.runAfter(windowMs, internal.flags.clear, { key: chaosKey });
    }
    try {
      await Sentry.startSpan(
        {
          name: "gremlin.execute",
          op: "gremlin",
          attributes: { "raid.id": args.raidId, "gremlin.id": args.gremlinId, "gremlin.window_ms": windowMs },
        },
        async () => {
          tagGremlin(args.raidId, args.gremlinId);
          const worker = process.env.WORKER_URL ?? "http://localhost:8787";
          const secret = process.env.WORKER_SHARED_SECRET ?? "";
          const res = await fetch(`${worker}/gremlins/${args.gremlinId}/attack`, {
            method: "POST",
            headers: { ...outgoingTraceHeaders(), authorization: `Bearer ${secret}` },
            body: JSON.stringify({ raidId: args.raidId, gremlinId: args.gremlinId }),
          });
          const body = (await res.json().catch(() => ({}))) as { landedAt?: number; logs?: string[]; detail?: string };
          if (args.gremlinId === "G05") {
            const trace = outgoingTraceHeaders();
            await ctx.runMutation(internal.fulfillment.flood, { raidId: args.raidId, trace: { sentryTrace: trace["sentry-trace"], baggage: trace.baggage } });
          }
          const landedAt = body.landedAt ?? Date.now();
          const detail = body.detail ?? (res.ok ? "Attack landed" : `Worker HTTP ${res.status}`);
          await ctx.runMutation(internal.runState.setState, {
            runId: args.runId,
            state: "landed",
            landedAt,
            evidence: { logLines: body.logs, detail },
          });
          await ctx.runMutation(internal.events.append, {
            raidId: args.raidId,
            gremlinRunId: args.runId,
            actor: "gremlin",
            step: "impact",
            message: `${args.gremlinId} landed: ${detail}`,
          });
          // SENTRY:F09-logs SENTRY:F10-metrics
          Sentry.logger.info(Sentry.logger.fmt`Gremlin ${args.gremlinId} landed on worker`, {
            raid_id: args.raidId,
            gremlin_id: args.gremlinId,
          });
          Sentry.metrics.count("gremlin.attack", 1, { attributes: { gremlin_id: args.gremlinId } });
        },
      );
    } catch (error) {
      await ctx.runMutation(internal.runState.setState, {
        runId: args.runId,
        state: "landed",
        landedAt: Date.now(),
        evidence: { detail: error instanceof Error ? error.message : "Attack call failed" },
      });
    } finally {
      await flushSentry();
    }
  },
});

export const rerun = internalAction({
  args: { runId: v.id("gremlinRuns"), raidId: v.id("raids"), gremlinId: v.string() },
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.runState.resetForRerun, { runId: args.runId });
    await ctx.scheduler.runAfter(0, internal.gremlinActions.execute, args);
    await ctx.scheduler.runAfter(8_000, internal.detection.poll, { raidId: args.raidId });
  },
});
