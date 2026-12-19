"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry } from "./lib/sentry";

export const ask = action({
  args: { raidId: v.id("raids"), question: v.string() },
  handler: async (ctx, args): Promise<{ answer: string }> => {
    initSentry();
    try {
      await ctx.runMutation(internal.copilot.add, { raidId: args.raidId, role: "user", body: args.question });
      await ctx.runMutation(internal.copilot.add, { raidId: args.raidId, role: "assistant", body: "Copilot is checking Sentry…" });
      const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
      const summary = (bundle?.runs ?? []).map((run) => {
        return `${run.gremlinId} state=${run.state} verdict=${run.verdict ?? ""} ttdMs=${run.ttdMs ?? ""} via=${run.detectedVia ?? ""} diagnosis=${run.diagnosis ?? ""} evidence=${run.evidence?.issueTitle ?? run.evidence?.detail ?? ""} seer=${run.evidence?.seerRootCause ?? ""}`;
      }).join("\n");
      const worker = process.env.WORKER_URL;
      const secret = process.env.WORKER_SHARED_SECRET;
      let answer = "The worker is not configured, so the copilot cannot reach the model. Raid data:\n" + summary;
      let tools: string[] = [];
      if (worker && secret) {
        const res = await fetch(`${worker}/copilot`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
          body: JSON.stringify({ raidId: args.raidId, question: args.question, raidSummary: summary }),
        });
        const body = (await res.json().catch(() => ({}))) as { answer?: string; tools?: string[]; error?: string };
        answer = body.answer ?? `Copilot HTTP ${res.status}${body.error ? `: ${body.error}` : ""}`;
        tools = body.tools ?? [];
      }
      if (tools.length) answer = `${answer}\n\nSentry tools available: ${tools.join(", ")}`;
      await ctx.runMutation(internal.copilot.replaceLast, { raidId: args.raidId, body: answer });
      await ctx.runMutation(internal.coverage.mark, { featureId: "F26", raidId: args.raidId });
      return { answer };
    } finally {
      await flushSentry();
    }
  },
});
