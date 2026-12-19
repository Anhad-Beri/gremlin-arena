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
3. Open the report for the detection score, Seer text when it is available, and **Fix in Sentry** on Silent Saboteur.

The Crumb & Co. shop at `/shop` is the victim. `/coverage` lists each Sentry feature as Verified live, Implemented in code, or Not available on this setup.

## Verified on production, Dec 19 2026

After the tunnel CORS fix, the live site sent `gremlin-web` an error (`gremlin tunnel check`), spans, and a replay. `gremlin-convex` received spans. A metric monitor for `checkout.total_mismatch` can be created through the detectors API. A full 18-gremlin raid was not re-run after this pass, so the README does not claim those features as verified.

## How Sentry powers it

The tag index with file paths is [docs/SENTRY_COVERAGE.md](docs/SENTRY_COVERAGE.md). Each row is a `SENTRY:Fxx` comment in source.

| Piece | Where |
| --- | --- |
| Browser, worker, and Convex SDKs | `apps/web/src/sentry.ts`, `apps/worker/src/instrument.ts`, `convex/lib/sentry.ts` |
| Trace from the browser into a Convex action and on to the worker | `convex/shopActions.ts` |
| Webhook plus tunnel | `convex/http.ts` |
| Detection poll | `convex/detection.ts` |
| Seer root cause | `convex/seer.ts` |
| Fix in Sentry | `convex/fixes.ts` |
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
