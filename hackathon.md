# Hackathon log

- **Project:** Gremlin Arena
- **Event:** Build Break
- **What it does:** Audits a Sentry setup, fires labeled test failures through it, and scores which kinds of breakage would be caught. Crumb & Co. is the built-in demo.
- **Live app:** https://gremlin-arena.vercel.app
- **Repo:** https://github.com/Anhad-Beri/gremlin-arena
- **Frontend:** Vercel
- **Convex deployment:** https://kindred-puffin-715.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/workpool
- **Partner stack:** convex, mastra, sentry, anchorbrowser
- **Convex features:** schema, tables, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** grok-3-mini
- **Started:** 2026-12-18T18:34:12Z
- **Last updated:** 2026-12-19T22:39:53Z

## Partner evidence

- **Convex:** raids, shop, detection, and the Sentry webhook (`convex/schema.ts`, `convex/raids.ts`, `convex/http.ts`)
- **Mastra:** ShopBot, Commander, and Copilot agents (`apps/worker/src/agents.ts`)
- **Sentry:** browser, worker, and Convex SDKs, plus setup audit and a scoped drill client (`apps/web/src/sentry.ts`, `convex/lib/sentry.ts`, `convex/audit.ts`, `convex/drill.ts`)
- **Anchor Browser:** the rage-click session against the public shop is wired in (`apps/worker/src/anchor.ts`), but Build Break credits haven't been distributed yet, so rage clicks currently run in the visitor's own browser (`apps/web/src/App.tsx`)

## Log

### 2026-12-18 - aad1c42
Shipped the arena in one session. Convex stores raids, gremlin runs, shop orders, and Sentry signals, and rate-limits launches. The worker attacks the bakery through Hono, Mastra agents on grok-3-mini, and an Anchor Browser session. The web app launches a raid and shows the score. Convex features: schema, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions (`convex/schema.ts`, `convex/raidActions.ts`, `convex/http.ts`, `apps/web/src/App.tsx`).

### 2026-12-18 - d53f783
Deployed production. The bakery and the raid lobby are on Vercel, the worker answers `/healthz` on Railway, and Convex production is `kindred-puffin-715`. A standard raid launched from the live site and gremlins moved to landed. Websocket connections to Convex are allowed by the site CSP (`apps/web/vercel.json`, `vercel.json`).

### 2026-12-18 - d7590f3
Added a bring-your-own Sentry flow and rebuilt the live raid. A workspace can run a setup audit or a labeled drill, and the demo raid narrates arming, impact, and Sentry polls on a system map. Misses carry a verdict and a fix instead of a bare blind spot (`convex/audit.ts`, `convex/detection.ts`, `apps/web/src/App.tsx`). Convex features: schema, indexes, queries, mutations, actions, HTTP actions.

### 2026-12-18 - 1f63c23
The workspace shows the pipeline drill step list after a drill finishes. The worker image copies the agent package and starts with `pnpm --filter worker start` (`apps/web/src/App.tsx`, `worker.Dockerfile`, `railway.json`).

### 2026-12-19 - 0c2772d
The Sentry tunnel now answers the browser preflight, and the live site delivered an error, spans, and a replay to `gremlin-web`. Monitor creation uses the detectors API. Audit and drill results no longer mark a check passed without a read-back (`convex/http.ts`, `convex/fixes.ts`, `convex/audit.ts`, `convex/drill.ts`).

### 2026-12-19 - bf7e973
The landing page offers the demo org with no token, the nav points at the demo raid, and coverage says Verified live only after a Sentry read (`apps/web/src/App.tsx`, `convex/coverageLive.ts`).

### 2026-12-19 - 45715f0
Auto-fix now works from start to finish. The arena shows what it would change in Sentry, asks once, creates the monitor with an alert to the token owner, and can undo it. On production, Silent Saboteur went from a blind spot to caught after a re-run (`convex/fixes.ts`, `convex/lib/monitors.ts`, `apps/web/src/components/FixPlan.tsx`).
The drill waits until each signal reads back and now covers logs, metrics, and a cron check-in. The audit only counts monitors that are on and connected to an alert (`convex/drill.ts`, `convex/audit.ts`).
The Mastra agents send their model and tool calls to Sentry as agent traces (`apps/worker/src/agents.ts`). Convex features: schema, indexes, queries, mutations, actions, scheduled functions, crons.

### 2026-12-19 - 7e64050
All 18 gremlins now cause a real failure and are graded on the signal it leaves. Null Pixie and Flag Flipper break real checkout code, and the browser attacks only count when the browser's own report reaches Sentry (`apps/worker/src/checkout.ts`, `apps/worker/src/index.ts`, `convex/detection.ts`).
Signed Sentry webhooks are matched to the raid that caused them, and Seer's root cause shows up on the lane it explains (`convex/http.ts`, `convex/seer.ts`, `convex/seerState.ts`).
Live fire works: agents are looked up by their own secret (`convex/workspaces.ts`, `convex/liveFire.ts`). Convex features: HTTP actions, mutations, queries, actions, scheduled functions, indexes.

### 2026-12-19 - 95e5e4c
The Incident Copilot now looks things up in Sentry before it answers. It calls Sentry's hosted MCP server through a Mastra MCP client, limited to seven read-only tools (`apps/worker/src/sentryMcp.ts`, `apps/worker/src/agents.ts`).
The chat lists each tool the model really called, what it searched for, and how long it took (`convex/schema.ts`, `convex/copilot.ts`, `apps/web/src/App.tsx`). Emails and IP addresses are removed from tool results first (`apps/worker/src/redact.ts`).
Added 23 screenshots of the Sentry org (`docs/sentry-evidence/`). Convex features: actions, mutations, queries, realtime queries.
