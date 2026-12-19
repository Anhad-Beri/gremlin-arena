# Gremlin Arena: a fire drill for your Sentry setup

Connect your Sentry org and Gremlin Arena audits the setup, fires safe test failures through it, and shows which kinds of breakage you would catch, how fast, and which ones would slip through, with a fix for each gap. Crumb & Co. is the built-in demo target so anyone can watch a full raid.

Sentry's own checks prove that data arrives. They do not prove that every kind of failure would be detected. That is the gap this app tests.

Built for Build Break 2026, Week 1, Sentry track.

## Try it

Live app: https://gremlin-arena.vercel.app
Worker: https://gremlin-arena-production.up.railway.app
Convex: https://kindred-puffin-715.convex.cloud

1. Open the live URL and choose **Test my Sentry setup**, or **Watch a demo raid** for Crumb & Co.
2. Watch the lanes move from attacking to a Sentry signal, or to a blind spot.
3. Open Silent Saboteur, the planned blind spot. Review the fix plan, apply it, and re-run. Sentry checks metric monitors over a 5-minute window, so the alert takes about 4 to 7 minutes. Every change can be undone.
4. Open the report for the detection score and what each gremlin left in Sentry.

The Crumb & Co. shop at `/shop` is the victim. `/coverage` asks Sentry about each feature when the page loads and says Verified live only when Sentry returns evidence.

## Verified on production, Dec 19 2026 (UTC)

- **Standard raid:** five of six gremlins caught, each from a real Sentry signal (issues, spans, agent traces, and a Session Replay rage click).
- **Blind spot, fix, re-run:** Silent Saboteur went unseen, the arena created a metric monitor, and the re-run was caught 276 seconds later by the issue that monitor opened.
- **Pipeline drill:** error, span, log, metric, cron check-in, and feedback were all sent and read back. It also found a real gap: Sentry kept the test email address. The fix plan's scrubbing change closes it, though Sentry can take a few minutes to apply it.
- **Also seen arriving:** web vitals, profiles, CSP reports, and uptime checks on the worker.

Not verified yet: Seer root cause (the Sentry org still needs its GitHub integration), signed webhooks, and a raid with all 18 gremlins. When Anchor Browser is unavailable, the rage clicks run in the visitor's own browser and the page says so.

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

## Screenshots still to capture

See the list at the bottom of `docs/context/04_SENTRY_PLAN.md`. Save them under `docs/sentry-evidence/`. Judges cannot log in to the Sentry org, so those images plus the in-app evidence feed are the proof.
