import { schedule } from "node-cron";
import * as Sentry from "@sentry/node";
import { flagOn } from "./flags";

export function startInventoryCron() {
  schedule("*/5 * * * *", async () => {
    // SENTRY:F14-crons
    await Sentry.withMonitor(
      "inventory-sync",
      async () => {
        if (await flagOn("chaos:G12")) {
          await new Promise((resolve) => setTimeout(resolve, 70_000));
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
