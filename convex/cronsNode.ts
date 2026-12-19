"use node";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { Sentry, flushSentry, initSentry } from "./lib/sentry";

export const janitor = internalAction({
  args: {},
  handler: async (ctx) => {
    initSentry();
    try {
      // SENTRY:F14-crons
      await Sentry.withMonitor(
        "convex-raid-janitor",
        async () => {
          const running = await ctx.runQuery(internal.raids.listRunning, {});
          for (const raid of running) {
            // Only restart a chain that died. A live chain polls about every 10s.
            if (Date.now() - (raid.lastPolledAt ?? raid.startedAt ?? raid.createdAt) < 45_000) continue;
            await ctx.scheduler.runAfter(0, internal.detection.poll, { raidId: raid._id });
          }
          await ctx.runMutation(internal.raids.promoteNext, {});
        },
        {
          schedule: { type: "crontab", value: "* * * * *" },
          checkinMargin: 2,
          maxRuntime: 2,
          timezone: "UTC",
        },
      );
    } finally {
      await flushSentry();
    }
  },
});
