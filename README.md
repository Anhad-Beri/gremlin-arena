# Gremlin Arena: chaos engineering for your observability

**Does your Sentry setup actually catch what breaks?** Gremlin Arena sends AI gremlins to attack a live bakery on purpose, then measures whether Sentry caught each attack, how fast, with what evidence, and what Seer says the root cause is. A blind spot can be closed with one click.

Built for Build Break 2026, Week 1, Sentry track.

## Try it

Live app: https://gremlin-arena.vercel.app
Worker: https://gremlin-arena-production.up.railway.app
Convex: https://kindred-puffin-715.convex.cloud

1. Open the live URL and choose **Launch a demo raid**.
2. Watch the lanes move from attacking to a Sentry signal, or to a blind spot.
3. Open the report for the detection score, Seer text when it is available, and **Fix in Sentry** on Silent Saboteur.

The Crumb & Co. shop at `/shop` is the victim. `/coverage` lists the Sentry features and whether a raid has verified them.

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
| Anchor Browser rage click | `apps/worker/src/anchor.ts` |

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
