import { gremlinById as defById } from "../packages/shared/src/gremlins";
import { outcomeForVerdict } from "../packages/shared/src/fixes";
import { detectionScore } from "../packages/shared/src/score";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";

export const finalize = internalMutation({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    const raid = await ctx.db.get(args.raidId);
    if (!raid || raid.status === "done") return;
    const runs = await ctx.db
      .query("gremlinRuns")
      .withIndex("by_raid", (q) => q.eq("raidId", args.raidId))
      .collect();
    const rows = runs.map((run) => {
      const def = defById(run.gremlinId);
      const evidence = run.evidence;
      return {
        weight: def.weight,
        detected: run.state === "detected",
        outcome: outcomeForVerdict(run.verdict, run.state === "detected"),
        ttdMs: run.ttdMs,
        windowMs: def.windowMs,
        evidence: {
          signal: Boolean(evidence?.issueId || evidence?.detail || run.detectedVia),
          trace: Boolean(evidence?.traceId),
          replayOrLogs: Boolean(evidence?.replayId || (evidence?.logLines && evidence.logLines.length > 0)),
          seer: Boolean(evidence?.seerRootCause),
        },
      };
    });
    const score = detectionScore(rows);
    const detected = runs.filter((run) => run.ttdMs != null);
    const avgTtdMs = detected.length ? Math.round(detected.reduce((sum, run) => sum + (run.ttdMs ?? 0), 0) / detected.length) : undefined;
    await ctx.db.patch(args.raidId, { status: "done", score, avgTtdMs, endedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.raids.promoteNext, {});
  },
});
