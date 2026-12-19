# Evidence from Sentry

Judges can't sign in to the demo Sentry org, so these screenshots show what is in it. All were taken on December 19, 2026, from the live site and its Sentry org. IP addresses are blurred or covered, and some images are cropped. Nothing else was changed.

Most come from [one raid with all 18 gremlins](https://gremlin-arena.vercel.app/raid/k57feqe5v9508pa0sa7dj431z18mdwqn). The blind spot, the fix, and the Copilot come from [a standard raid](https://gremlin-arena.vercel.app/raid/k57cz9ac8s007jwye4qpzwtcad8mdm8s).

## The main story

| Image | What it shows |
| --- | --- |
| [01-trace](01-trace.png) | One trace from Convex (`gremlin.execute`) into the worker (`POST /api/checkout`, `gremlin.molasses`) |
| [02-agent-trace](02-agent-trace.png) | Token Furnace: ShopBot's model call, its tokens, and two `ramble` tool calls |
| [03-seer-root-cause](03-seer-root-cause.png) | Seer's root cause for Null Pixie: checkout reads the cart without checking it |
| [04-blind-spot](04-blind-spot.png) | Silent Saboteur marked "true blind", with the fix plan open |
| [05-monitor-created](05-monitor-created.png) | The monitor the arena created in Sentry, and the issue it opened |
| [06-caught-after-fix](06-caught-after-fix.png) | The same attack after the fix, caught by that monitor in 75.8 seconds |
| [07-replay-rage-click](07-replay-rage-click.png) | Session Replay of the shop, with one rage click on the coupon button |
| [08-raid-18](08-raid-18.png) | The 18-gremlin raid, after the blind spot was fixed and re-run |
| [23-copilot-mcp](23-copilot-mcp.png) | The Incident Copilot's answers, with the Sentry MCP tools it called for each one |

## One signal each

| Image | What it shows |
| --- | --- |
| [09-logs](09-logs.png) | Logs from Silent Saboteur: "checkout total diverged from the sum of line items" |
| [10-metrics](10-metrics.png) | The `checkout.total_mismatch` metric, spiking during raids |
| [11-flag-on-error](11-flag-on-error.png) | Flag Flipper's error with `new-checkout` set to true, and the attached raid manifest |
| [12-cron-timeout](12-cron-timeout.png) | The cron monitor and the timeout issue from Clock Stopper. The long yellow stretch is a timer bug of ours, fixed that afternoon |
| [13-uptime](13-uptime.png) | The worker's uptime monitor, with the downtime from Blackout in bright red and the recovery after it |
| [14-csp-report](14-csp-report.png) | A blocked inline script, reported by the browser from a raid page |
| [15-scrubbed-event](15-scrubbed-event.png) | Data Leaker's card and email, stored as `[Filtered]` |
| [16-feedback](16-feedback.png) | Angry Customer's message in User Feedback |
| [17-profile](17-profile.png) | A CPU profile where `scoreRecommendations` takes 81.5% of the time |
| [18-queues](18-queues.png) | The `fulfillment` queue, with an average wait of 10.28 seconds |
| [19-caches](19-caches.png) | Cache misses on `GET /api/price` |
| [20-suspect-commit](20-suspect-commit.png) | The commit Sentry suspects for the Null Pixie crash |
| [21-webhooks](21-webhooks.png) | Sentry's log of webhooks sent to Convex, each answered with 200 |
| [22-coverage](22-coverage.png) | The top of the coverage page, which asks Sentry about each feature as it loads |

## Not shown

- **Resilience dashboard:** it has not been created in Sentry.
- **N+1 issue:** Sentry has not opened one. Echo Chamber is caught from the trace instead.
