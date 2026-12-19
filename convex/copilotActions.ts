"use node";

import { v } from "convex/values";
import { playFor } from "../packages/shared/src/fixes";
import { GREMLINS } from "../packages/shared/src/gremlins";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry } from "./lib/sentry";

type ToolCall = { name: string; detail: string; ok: boolean; ms: number };

export const ask = action({
  args: { raidId: v.id("raids"), question: v.string() },
  handler: async (ctx, args): Promise<{ answer: string }> => {
    initSentry();
    try {
      await ctx.runMutation(internal.copilot.add, { raidId: args.raidId, role: "user", body: args.question });
      await ctx.runMutation(internal.copilot.add, { raidId: args.raidId, role: "assistant", body: "Copilot is checking Sentry…" });
      const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
      const summary = (bundle?.runs ?? []).map((run) => {
        return `${run.gremlinId} name=${GREMLINS.find((gremlin) => gremlin.id === run.gremlinId)?.name ?? ""} state=${run.state} verdict=${run.verdict ?? ""} ttdMs=${run.ttdMs ?? ""} via=${run.detectedVia ?? ""} diagnosis=${run.diagnosis ?? ""} evidence=${run.evidence?.issueTitle ?? run.evidence?.detail ?? ""} seer=${run.evidence?.seerRootCause ?? "none"} recommendedFix=${run.state === "detected" ? "none needed" : playFor(run.gremlinId, run.verdict ?? "true_blind").steps.join(" ")}`;
      }).join("\n");
      const worker = process.env.WORKER_URL;
      const secret = process.env.WORKER_SHARED_SECRET;
      let answer = "The worker is not configured, so the copilot cannot reach the model. Raid data:\n" + summary;
      let tools: ToolCall[] | undefined;
      if (worker && secret) {
        const res = await fetch(`${worker}/copilot`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
          body: JSON.stringify({ raidId: args.raidId, question: args.question, raidSummary: summary }),
        });
        const body = (await res.json().catch(() => ({}))) as { answer?: string; error?: string; tools?: ToolCall[] };
        tools = body.tools;
        answer = body.answer ?? `Copilot HTTP ${res.status}${body.error ? `: ${body.error}` : ""}`;
      }
      await ctx.runMutation(internal.copilot.replaceLast, { raidId: args.raidId, body: answer, tools });
      return { answer };
    } finally {
      await flushSentry();
    }
  },
});
