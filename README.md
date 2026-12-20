# Gremlin Arena: a fire drill for your Sentry setup

**Demo video (2:30): https://youtu.be/D5s48PIXIT8**

Connect your Sentry org and Gremlin Arena audits the setup, fires safe test failures through it, and shows which kinds of breakage you would catch, how fast, and which ones would slip through, with a fix for each gap. Crumb & Co. is the built-in demo target so anyone can watch a full raid.

Sentry's own checks prove that data arrives. They do not prove that every kind of failure would be detected. That is the gap this app tests.

Built for Build Break 2026, Week 1, Sentry track.

## Try it

Live app: https://gremlin-arena.vercel.app
Worker: https://gremlin-arena-production.up.railway.app/healthz
Convex: https://kindred-puffin-715.convex.cloud

1. Open the live URL and choose **Test my Sentry setup**, or **Watch a demo raid** for Crumb & Co.
2. Watch the lanes move from attacking to a Sentry signal, or to a blind spot.
3. Open Silent Saboteur, the planned blind spot. Review the fix plan, apply it, and re-run. Sentry checks metric monitors over a 5-minute window, so the alert can take a few minutes. Every change can be undone.
4. Open the report for the detection score and what each gremlin left in Sentry.

The Crumb & Co. shop at `/shop` is the victim. `/coverage` asks Sentry about each feature when the page loads and says Verified live only when Sentry returns evidence.

## Screenshots

**Distributed trace:** one request, from Convex into the worker.

![Trace waterfall across Convex and the worker](docs/sentry-evidence/01-trace.png)

**Seer root cause:** it found the real bug in the checkout code.

![Seer root cause on the Null Pixie issue](docs/sentry-evidence/03-seer-root-cause.png)

**AI agent tracing:** the support bot burning tokens, with its model call, tokens, and tool calls.

![Agent trace with model call, tokens, and tool calls](docs/sentry-evidence/02-agent-trace.png)

**The monitor Gremlin Arena created:** `checkout.total_mismatch`, added to Sentry after one confirmation.

![The checkout.total_mismatch metric monitor Gremlin Arena created in Sentry](docs/sentry-evidence/05-monitor-created.png)

## Verified on production, Dec 19 2026 (UTC)

- **All 18 gremlins:** 17 caught on the first run, each by the signal it is graded on. The 18th, Silent Saboteur, is the planned blind spot.
- **Blind spot, fix, re-run:** the arena created a metric monitor for Silent Saboteur, and the issue that monitor opened caught the re-run in 76 and 128 seconds in the two most recent raids. Sentry checks metric monitors over a 5-minute window, so it varies: earlier runs took up to 309 seconds.
- **Webhooks:** Sentry pushes errors to Convex with a signed webhook, which caught Null Pixie 9.7 seconds after it landed.
- **Seer:** it wrote a root cause for Null Pixie, Broken Tool, and Flag Flipper, which all hit bugs in the bakery's own code.
- **Copilot:** it answered three questions by calling Sentry's MCP server, and the tool calls show up in the chat and as spans in Sentry. It can reach seven tools, all read-only, and emails and IP addresses are removed before the model sees the results.
- **Pipeline drill:** error, span, log, metric, cron check-in, and feedback were all sent and read back. It also found a real gap: Sentry kept the test email address. The fix plan's scrubbing change closes it, though Sentry can take a few minutes to apply it.
- **Also seen arriving:** web vitals, profiles, CSP reports, and uptime checks on the worker.

The Anchor Browser integration is wired in, but Build Break credits haven't been distributed yet, so rage clicks currently run in the visitor's own browser, and the page says so.

## How Sentry powers it

The tag index with file paths is [docs/SENTRY_COVERAGE.md](docs/SENTRY_COVERAGE.md). Each row is a `SENTRY:Fxx` comment in source.

| Piece | Where |
| --- | --- |
| Browser, worker, and Convex SDKs | `apps/web/src/sentry.ts`, `apps/worker/src/instrument.ts`, `convex/lib/sentry.ts` |
| Trace from the browser into a Convex action and on to the worker | `convex/shopActions.ts` |
| Webhook plus tunnel | `convex/http.ts` |
| Detection poll | `convex/detection.ts` |
| Seer root cause | `convex/seer.ts` |
| Fix plan, apply, and undo | `convex/fixes.ts`, `convex/lib/monitors.ts` |
| ShopBot, Commander, Copilot | `apps/worker/src/agents.ts` |
| Copilot's read-only Sentry MCP tools | `apps/worker/src/sentryMcp.ts` |
| Setup audit and drill | `convex/audit.ts`, `convex/drill.ts` |
| Live-fire agent | `packages/agent` |
| Anchor Browser rage click | `apps/worker/src/anchor.ts` |

The agent package is `packages/agent` (`gremlin-arena-agent`). It is not published to npm. Install it from this repo. Crumb & Co.'s worker polls the same signed command API.

## Stack

Convex (tables, realtime queries, actions, HTTP actions, scheduler, crons, rate limiter, workpool) · Sentry · Mastra · Anchor Browser

## Local development

```bash
pnpm i
npx convex dev
pnpm --filter worker dev
pnpm --filter web dev
```

Copy `.env.example`. Real values stay in `.env.local` and are never committed. `pnpm sentry:provision` pushes the JSON in `sentry/` when `SENTRY_AUTH_TOKEN` is set. `pnpm sentry:coverage` refreshes the tag index.

## Safety

Gremlins only target this app. Chaos flags expire. Refunds require a signed token. Card numbers and emails are scrubbed before they leave the process. The Token Furnace agent is capped at 8 steps.

## Evidence

Judges cannot sign in to the Sentry org, so these screenshots, along with the [four above](#screenshots), show what is in it. IP addresses are covered. [The evidence page](docs/sentry-evidence/README.md) explains all 23.

**The blind spot.** Order totals were wrong, nothing crashed, and nobody was told.

![Silent Saboteur marked true blind, with a fix plan](docs/sentry-evidence/04-blind-spot.png)

**The re-run.** The same attack, now caught by that monitor.

![Silent Saboteur detected after the fix](docs/sentry-evidence/06-caught-after-fix.png)

**The Copilot.** It looks things up with read-only Sentry MCP tools and lists every call.

![Incident Copilot answers with the Sentry MCP tools it called](docs/sentry-evidence/23-copilot-mcp.png)

<details>
<summary>The other 16 screenshots</summary>

**Session Replay with a rage click**

![Session Replay with a rage click](docs/sentry-evidence/07-replay-rage-click.png)

**The raid with all 18 gremlins**

![The raid with all 18 gremlins](docs/sentry-evidence/08-raid-18.png)

**Logs from Silent Saboteur**

![Logs from Silent Saboteur](docs/sentry-evidence/09-logs.png)

**The checkout.total_mismatch metric**

![The checkout.total_mismatch metric](docs/sentry-evidence/10-metrics.png)

**Feature flag on an error**

![Feature flag on an error](docs/sentry-evidence/11-flag-on-error.png)

**Cron monitor with a timeout**

![Cron monitor with a timeout](docs/sentry-evidence/12-cron-timeout.png)

**Uptime monitor with downtime and recovery**

![Uptime monitor with downtime and recovery](docs/sentry-evidence/13-uptime.png)

**CSP report for a blocked inline script**

![CSP report for a blocked inline script](docs/sentry-evidence/14-csp-report.png)

**Card and email stored as Filtered**

![Card and email stored as Filtered](docs/sentry-evidence/15-scrubbed-event.png)

**User feedback**

![User feedback](docs/sentry-evidence/16-feedback.png)

**CPU profile flame graph**

![CPU profile flame graph](docs/sentry-evidence/17-profile.png)

**Queue wait time**

![Queue wait time](docs/sentry-evidence/18-queues.png)

**Cache miss rate**

![Cache miss rate](docs/sentry-evidence/19-caches.png)

**Suspect commit**

![Suspect commit](docs/sentry-evidence/20-suspect-commit.png)

**Webhook delivery log**

![Webhook delivery log](docs/sentry-evidence/21-webhooks.png)

**The live coverage page**

![The live coverage page](docs/sentry-evidence/22-coverage.png)

</details>
