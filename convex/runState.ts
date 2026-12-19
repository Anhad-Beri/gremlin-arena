import { v } from "convex/values";
import { evidenceValidator } from "./schema";
import { internalMutation, internalQuery } from "./_generated/server";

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
    if (evidence) {
      const current = await ctx.db.get(runId);
      clean.evidence = { ...(current?.evidence ?? {}), ...evidence };
    }
    await ctx.db.patch(runId, clean);
  },
});

export const resetForRerun = internalMutation({
  args: { runId: v.id("gremlinRuns") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.runId, {
      state: "queued",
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
