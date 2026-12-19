import { schedule } from "node-cron";
import * as Sentry from "@sentry/node";
import { flagOn } from "./flags";

export function startInventoryCron() {
  // Five seconds past the minute. The timer can fire just before the minute, and Sentry then counts that
  // check-in for the wrong slot and reports the right one as missed.
  schedule("5 */5 * * * *", async () => {
    // SENTRY:F14-crons
    await Sentry.withMonitor(
      "inventory-sync",
      async () => {
        if (await flagOn("chaos:G12")) {
          await new Promise((resolve) => setTimeout(resolve, 3 * 60_000));
        }
        Sentry.logger.info("inventory-sync finished", { job: "inventory-sync" });
      },
      {
        schedule: { type: "crontab", value: "*/5 * * * *" },
        checkinMargin: 1,
        maxRuntime: 1,
        timezone: "UTC",
      },
    );
  });
}
