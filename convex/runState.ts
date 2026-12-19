import { v } from "convex/values";
import { evidenceValidator } from "./schema";
import { BROWSER_GREMLINS, BROWSER_RAN, BROWSER_WAIT } from "../packages/shared/src/gremlins";
import { internalMutation, internalQuery, mutation } from "./_generated/server";

export const bundle = internalQuery({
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
    return { raid, runs, signals };
  },
});

export const setState = internalMutation({
  args: {
    runId: v.id("gremlinRuns"),
    state: v.string(),
    launchedAt: v.optional(v.number()),
    landedAt: v.optional(v.number()),
    detectedAt: v.optional(v.number()),
    ttdMs: v.optional(v.number()),
    detectedVia: v.optional(v.string()),
    evidence: v.optional(evidenceValidator),
    fixSuggestion: v.optional(v.string()),
    fixAppliedAt: v.optional(v.number()),
    verdict: v.optional(v.string()),
    diagnosis: v.optional(v.string()),
    why: v.optional(v.string()),
    fixHow: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { runId, evidence, ...patch } = args;
    const clean: Record<string, unknown> = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
    const current = await ctx.db.get(runId);
    // A webhook can report the signal before the attack call returns. Landing must not undo that.
    const caughtEarly = patch.state === "landed" && current?.state === "detected";
    if (caughtEarly) delete clean.state;
    if (evidence) clean.evidence = caughtEarly ? { ...evidence, ...current?.evidence } : { ...(current?.evidence ?? {}), ...evidence };
    await ctx.db.patch(runId, clean);
  },
});

// The only way a run becomes detected. The poll and the webhook race for it, and the first one wins.
export const markDetected = internalMutation({
  args: { runId: v.id("gremlinRuns"), via: v.string(), at: v.number(), evidence: evidenceValidator },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run?.launchedAt || (run.state !== "attacking" && run.state !== "landed")) return null;
    const ttdMs = Math.max(0, args.at - (run.landedAt ?? run.launchedAt));
    await ctx.db.patch(run._id, {
      state: "detected",
      verdict: "detected",
      detectedAt: args.at,
      ttdMs,
      detectedVia: args.via,
      diagnosis: args.evidence.detail,
      evidence: { ...run.evidence, ...args.evidence },
    });
    await ctx.db.insert("raidEvents", {
      raidId: run.raidId,
      gremlinRunId: run._id,
      ts: Date.now(),
      actor: "sentry",
      step: "detected",
      message: `${run.gremlinId} detected via ${args.via} in ${(ttdMs / 1000).toFixed(1)}s`,
      featureId: args.via,
    });
    return { ttdMs };
  },
});

// An open raid page says it ran a browser attack, so a missing signal now counts as a miss.
export const browserAttackRan = mutation({
  args: { runId: v.id("gremlinRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || run.state !== "landed" || !BROWSER_GREMLINS.includes(run.gremlinId) || run.evidence?.detail !== BROWSER_WAIT) return;
    await ctx.db.patch(run._id, { landedAt: Date.now(), evidence: { ...run.evidence, detail: BROWSER_RAN } });
  },
});

export const resetForRerun = internalMutation({
  args: { runId: v.id("gremlinRuns") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.runId, {
      state: "queued",
      launchedAt: undefined,
      evidence: undefined,
      detectedAt: undefined,
      ttdMs: undefined,
      detectedVia: undefined,
      fixSuggestion: undefined,
      landedAt: undefined,
      verdict: undefined,
      diagnosis: undefined,
      why: undefined,
      fixHow: undefined,
    });
  },
});
