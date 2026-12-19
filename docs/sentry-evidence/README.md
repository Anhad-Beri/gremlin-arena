# Evidence screenshots

Judges can't sign in to the demo Sentry org, so these images are the proof. Save each one in this folder under the name in the first column.

**Take them before January 1, 2027.** The Business trial ends then, and older data may stop being visible.

## Before you save anything

This repo is public. Crop or blur these in every image:

- **IP addresses.** A replay uses the visitor's IP as its page title. Issue pages show it under User and in the tags.
- **Your email address.** It shows up in the account menu, as an assignee, and under suspect commits.
- **Keys and secrets.** Don't capture Settings → Client Keys, Developer Settings, or Auth Tokens.

Use dark mode and a window about 1600 pixels wide. Close the Seer Agent side panel unless it is the subject.

The links come from the 18-gremlin raid on December 19, 2026: https://gremlin-arena.vercel.app/raid/k57feqe5v9508pa0sa7dj431z18mdwqn

## Take these first

| File | Page | What has to be visible |
| --- | --- | --- |
| `01-trace.png` | [Trace](https://anhad-beri.sentry.io/explore/traces/trace/d20f3c576b654749a2c68eebde27447c/) | One waterfall with Convex (`gremlin.execute`) and worker (`POST /api/checkout`, `gremlin.molasses`) spans |
| `02-agent-trace.png` | [Trace](https://anhad-beri.sentry.io/explore/traces/trace/8aae8ddd4766475088efcf9ce8e61ed1/) → **Agent Activity** tab | ShopBot's run, the model call with its tokens, and the `ramble` tool calls |
| `03-seer-root-cause.png` | [Null Pixie issue](https://anhad-beri.sentry.io/issues/7908460589/) → Seer Autofix panel | Seer's root cause: checkout reads the cart without checking it |
| `04-blind-spot.png` | The raid page, right after a new standard raid | Silent Saboteur marked "true blind", with the fix plan open |
| `05-monitor-created.png` | **Open in Sentry** on the applied fix | The monitor "Gremlin Arena checkout.total_mismatch" and its description |
| `06-caught-after-fix.png` | The same raid page after the re-run | Silent Saboteur "detected" via Alerts and monitors |
| `07-replay-rage-click.png` | [Replay](https://anhad-beri.sentry.io/explore/replays/1d23474798cc42f9a1b699da0445bfe5/) | Rage Clicks 1 and the coupon button. **Crop the IP address in the title** |
| `08-raid-18.png` | The raid link above | The finished raid with its lanes and "18 of 18 gremlins resolved" |

Take 04, 05, and 06 in one sitting. Starting another raid deletes the monitor.

## Then these

| File | Page | What has to be visible |
| --- | --- | --- |
| `09-logs.png` | [Logs, filtered to G11](https://anhad-beri.sentry.io/explore/logs/?statsPeriod=24h&logsQuery=gremlin_id%3AG11) | "checkout total diverged from the sum of line items" |
| `10-metrics.png` | [Metrics](https://anhad-beri.sentry.io/explore/metrics/), choose `checkout.total_mismatch` | The spike during a raid |
| `11-flag-on-error.png` | [Flag Flipper issue](https://anhad-beri.sentry.io/issues/7908462226/) → Feature Flags | `new-checkout` is true |
| `12-cron-timeout.png` | [inventory-sync monitor](https://anhad-beri.sentry.io/monitors/11321029/) | The timeout from Clock Stopper among the OK check-ins |
| `13-uptime.png` | [Worker uptime monitor](https://anhad-beri.sentry.io/monitors/11324424/) | The outage from Blackout, then the recovery |
| `14-csp-report.png` | [CSP issue](https://anhad-beri.sentry.io/issues/7907382892/) | "Blocked 'script' from 'inline:'" on a raid page |
| `15-scrubbed-event.png` | [Data Leaker issue](https://anhad-beri.sentry.io/issues/7908449361/) → Additional Data | Card and email shown as `[Filtered]` |
| `16-feedback.png` | [Angry Customer feedback](https://anhad-beri.sentry.io/issues/7908462606/) | The message, with its raid tags |
| `17-profile.png` | Trace from `02` → **Profiles** tab | `scoreRecommendations` in the flame graph |
| `18-queues.png` | Dashboards → Queues | The `fulfillment` queue and its wait time |
| `19-caches.png` | Dashboards → Caches | Cache misses from the catalog |
| `20-suspect-commit.png` | Null Pixie issue → Suspect Commits | The commit that added the checkout code. **Crop the email address** |
| `21-webhooks.png` | The raid page header during a raid | "Webhook ● live" and a lane caught via webhooks |
| `22-coverage.png` | https://gremlin-arena.vercel.app/coverage | The Verified live rows |

## Leave these out

They are on the original list in `docs/context/04_SENTRY_PLAN.md`, but there is nothing to show yet:

- **Resilience dashboard:** it has not been created in Sentry.
- **Copilot using Sentry MCP:** no MCP tool call has been recorded.
- **N+1 issue:** Sentry has not opened one. Echo Chamber is caught from the trace instead.
