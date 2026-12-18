"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry } from "./lib/sentry";

export const ask = action({
  args: { raidId: v.id("raids"), question: v.string() },
  handler: async (ctx, args) => {
    initSentry();
    try {
      await ctx.runMutation(internal.copilot.add, { raidId: args.raidId, role: "user", body: args.question });
      const worker = process.env.WORKER_URL;
      const secret = process.env.WORKER_SHARED_SECRET;
      let answer = "The worker is not configured, so the copilot cannot reach Sentry MCP yet.";
      if (worker && secret) {
        const res = await fetch(`${worker}/copilot`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
          body: JSON.stringify({ raidId: args.raidId, question: args.question }),
        });
        const body = (await res.json().catch(() => ({}))) as { answer?: string };
        answer = body.answer ?? `Copilot HTTP ${res.status}`;
      }
      await ctx.runMutation(internal.copilot.add, { raidId: args.raidId, role: "assistant", body: answer });
      await ctx.runMutation(internal.coverage.mark, { featureId: "F26", raidId: args.raidId });
      return { answer };
    } finally {
      await flushSentry();
    }
  },
});
