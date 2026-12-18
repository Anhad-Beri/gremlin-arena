# Hackathon log

- **Project:** Gremlin Arena
- **Event:** Build Break
- **What it does:** Sends AI gremlins to attack a bakery shop and scores whether Sentry detects each attack, how fast, and with what evidence.
- **Live app:** not deployed
- **Repo:** none
- **Frontend:** Vercel
- **Convex deployment:** https://calm-schnauzer-205.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/workpool
- **Partner stack:** convex, mastra, sentry, anchorbrowser
- **Convex features:** schema, tables, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** grok-3-mini
- **Started:** 2026-12-18T18:34:12Z
- **Last updated:** 2026-12-18T18:34:21Z

## Partner evidence

- **Convex:** raids, shop, detection, and the Sentry webhook (`convex/schema.ts`, `convex/raids.ts`, `convex/http.ts`)
- **Mastra:** ShopBot, Commander, and Copilot agents (`apps/worker/src/agents.ts`)
- **Sentry:** browser, worker, and Convex SDKs plus the feature tag index (`apps/web/src/sentry.ts`, `apps/worker/src/instrument.ts`, `convex/lib/sentry.ts`)
- **Anchor Browser:** rage-click session against the public shop (`apps/worker/src/anchor.ts`)

## Log

### 2026-12-18 - aad1c42
Shipped the arena in one session. Convex stores raids, gremlin runs, shop orders, and Sentry signals, and rate-limits launches. The worker attacks the bakery through Hono, Mastra agents on grok-3-mini, and an Anchor Browser session. The web app launches a raid and shows the score. Convex features: schema, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions (`convex/schema.ts`, `convex/raidActions.ts`, `convex/http.ts`, `apps/web/src/App.tsx`).
