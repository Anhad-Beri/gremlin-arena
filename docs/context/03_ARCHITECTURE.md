# 03: Architecture

## High-level

```
                         ┌──────────────────────────────────────────────┐
                         │                 SENTRY (SaaS)                │
                         │ projects: gremlin-web, gremlin-worker,       │
                         │           gremlin-convex                     │
                         │ Issues · Traces · Replays · Logs · Metrics · │
                         │ Profiles · Crons · Uptime · Feedback · Seer  │
                         └──────▲───────────────▲──────────────┬────────┘
              SDK events/       │               │ REST API     │ Integration-platform
              envelopes         │               │ (pull)       │ webhooks (push)
 ┌──────────────────────┐       │   ┌───────────┴──────────┐   │
 │ apps/web (React/Vite)│───────┼──▶│ convex/ (Convex)      │◀──┘  POST /sentry/webhook
 │  • Arena UI          │ queries/  │  • tables + real-time │
 │  • Crumb & Co. shop  │ mutations │  • raid orchestration │
 │  • @sentry/react     │ actions   │  • Detection Engine   │
 │  tunnel ─────────────┼──────────▶│  • /sentry/tunnel     │
 └──────────▲───────────┘ +trace    │  • Seer + Fix actions │
            │ (Anchor cloud         └──────────┬────────────┘
            │  browser visits /shop)           │ fetch + sentry-trace/baggage headers
            │                                  ▼
 ┌──────────┴────────────┐          ┌──────────────────────────────┐
 │ Anchor Browser (cloud)│◀─────────│ apps/worker (Node 22 + Hono)  │
 │ rage clicks, feedback │ CDP      │  • victim APIs (price, catalog│
 └───────────────────────┘          │    recommendations, healthz)  │
                                    │  • Mastra agents: ShopBot,    │
                                    │    Gremlin Commander, Copilot │
                                    │  • Sentry MCP (stdio) client  │
                                    │  • gremlin attack executors   │
                                    │  • node-cron inventory-sync   │
                                    │  • @sentry/node + profiling   │
                                    └──────────────────────────────┘
```

**Why a separate worker?** Sentry's Mastra integration, Node profiling, cron instrumentation and
OpenTelemetry auto-instrumentation need a long-lived Node process with Sentry **preloaded**
(`node --import ./instrument.js`). Convex actions are short-lived functions, so they handle
orchestration and real-time state, and the worker handles agents and the victim backend.
That split also gives us a genuine **3-hop distributed trace** (browser → Convex → worker → LLM),
which looks great in Sentry's trace view.

## Monorepo layout (pnpm workspaces)

```
gremlin-arena/
├─ convex/                     # Convex backend (root-level, shared by apps)
│  ├─ schema.ts
│  ├─ convex.config.ts         # Convex components (rate-limiter, workpool)
│  ├─ http.ts                  # /sentry/webhook, /sentry/tunnel
│  ├─ raids.ts  gremlins.ts  detection.ts  scoring.ts  seer.ts  fixes.ts
│  ├─ shop.ts  flags.ts  fulfillment.ts  copilot.ts  coverage.ts
│  ├─ crons.ts                 # Convex crons (raid janitor, detection poll fallback)
│  └─ lib/sentry.ts            # Sentry init/flush helpers for "use node" actions
├─ apps/
│  ├─ web/                     # React 19 + Vite + React Router v7 + Tailwind + shadcn/ui
│  │  ├─ src/sentry.ts         # Sentry.init (browser)
│  │  ├─ src/routes/…          # lobby, raid, report, coverage, shop
│  │  └─ vite.config.ts        # @sentry/vite-plugin (source maps, release, commits)
│  └─ worker/                  # Node 22 + Hono
│     ├─ src/instrument.ts     # Sentry.init (node), preloaded
│     ├─ src/index.ts          # Hono app
│     ├─ src/agents/           # shopbot.ts, commander.ts, copilot.ts (Mastra)
│     ├─ src/gremlins/         # one file per gremlin executor
│     ├─ src/victim/           # catalog (cache), pricing, recommendations, healthz
│     ├─ src/cron/inventorySync.ts
│     └─ src/anchor.ts         # Anchor Browser session helper
├─ packages/shared/            # gremlin catalog, ids, tag constants, zod schemas
├─ scripts/
│  ├─ sentry-coverage.ts       # greps // SENTRY:Fxx tags → docs/SENTRY_COVERAGE.md
│  └─ seed.ts                  # products, reviews, Hall of Fame raid
├─ .github/workflows/
│  ├─ ci.yml                   # typecheck, build, Sentry release + source maps + deploy marker
│  └─ scheduled-raid.yml       # runs a raid every 6h, wrapped in a Sentry cron check-in
├─ .agents/skills/buildbreak/  # official Build Break skill files
├─ docs/  (SENTRY_COVERAGE.md, sentry-evidence/*.png, architecture.png)
├─ hackathon.md   README.md   .env.example
```

## Convex schema (starting point)

```ts
// convex/schema.ts
raids: defineTable({
  status: v.union(v.literal("queued"), v.literal("running"), v.literal("scoring"), v.literal("done")),
  mode: v.union(v.literal("standard"), v.literal("custom"), v.literal("commander")),
  gremlinIds: v.array(v.string()),
  goal: v.optional(v.string()),            // commander mode
  commanderPlan: v.optional(v.string()),
  score: v.optional(v.number()),
  avgTtdMs: v.optional(v.number()),
  traceId: v.optional(v.string()),         // root trace of the raid launch
  createdAt: v.number(), startedAt: v.optional(v.number()), endedAt: v.optional(v.number()),
  hallOfFame: v.optional(v.boolean()),
}).index("by_status", ["status"]).index("by_createdAt", ["createdAt"]),

gremlinRuns: defineTable({
  raidId: v.id("raids"),
  gremlinId: v.string(),                   // "G01".."G18"
  state: v.string(),                       // queued|attacking|landed|detected|blind_spot|reverted
  launchedAt: v.optional(v.number()), landedAt: v.optional(v.number()),
  detectedAt: v.optional(v.number()), ttdMs: v.optional(v.number()),
  detectedVia: v.optional(v.string()),     // feature id e.g. "F08"
  evidence: v.optional(v.object({
    issueId: v.optional(v.string()), issueUrl: v.optional(v.string()), issueTitle: v.optional(v.string()),
    traceId: v.optional(v.string()), replayId: v.optional(v.string()),
    logLines: v.optional(v.array(v.string())), metricValue: v.optional(v.number()),
    seerRootCause: v.optional(v.string()), seerSolution: v.optional(v.string()),
  })),
  fixSuggestion: v.optional(v.string()), fixAppliedAt: v.optional(v.number()),
}).index("by_raid", ["raidId"]).index("by_state", ["state"]),

sentrySignals: defineTable({            // raw-ish inbox of everything Sentry told us
  source: v.union(v.literal("webhook"), v.literal("poll")),
  resource: v.string(), action: v.optional(v.string()),
  raidId: v.optional(v.id("raids")), gremlinId: v.optional(v.string()),
  summary: v.string(), sentryIssueId: v.optional(v.string()), traceId: v.optional(v.string()),
  receivedAt: v.number(), requestId: v.optional(v.string()),   // dedupe webhook retries
}).index("by_raid", ["raidId"]).index("by_requestId", ["requestId"]),

seerRuns:   defineTable({ gremlinRunId: v.id("gremlinRuns"), issueId: v.string(), status: v.string(),
                          rootCause: v.optional(v.string()), solution: v.optional(v.string()), updatedAt: v.number() }),
flags:      defineTable({ key: v.string(), variant: v.string(), updatedAt: v.number() }).index("by_key", ["key"]),
coverage:   defineTable({ featureId: v.string(), lastVerifiedAt: v.number(), raidId: v.optional(v.id("raids")) }).index("by_feature", ["featureId"]),
// victim app
products, reviews, carts, orders (orders: { items, total, expectedTotal, status, traceId }),
fulfillmentJobs,
copilotMessages,
```

Use Convex components (they count as real Convex usage, list them in hackathon.md "Components"):
- `@convex-dev/rate-limiter`: global raid limits, LLM and Anchor caps
- `@convex-dev/workpool`: fulfillment queue (Queue Clog gremlin target)

## Distributed tracing across Convex (key technique, show it off)

Convex's client doesn't send HTTP trace headers to actions, so **we propagate trace context
explicitly as an argument**:

```ts
// web: calling a Convex action inside an active span
const trace = Sentry.getTraceData(); // { "sentry-trace": "...", baggage: "..." }   VERIFY name/shape
await runCheckout({ cartId, _trace: { sentryTrace: trace["sentry-trace"], baggage: trace.baggage } });

// convex/shop.ts ("use node" action)
return Sentry.continueTrace({ sentryTrace: args._trace?.sentryTrace, baggage: args._trace?.baggage }, () =>
  Sentry.startSpan({ name: "convex.action shop.checkout", op: "function.convex" }, async () => {
    const headers = Sentry.getTraceData();                  // inject manually into worker fetch
    const res = await fetch(`${WORKER_URL}/api/price`, { method: "POST", headers: { ...headers, ... }, body });
    ...
  }));
// always: finally { await Sentry.flush(2000) }   // short-lived runtime
```
The worker's Hono instrumentation continues the trace automatically. Result: **one trace,
browser → Convex action → worker → Mastra agent → LLM call**. Document this in the README
with a trace-view screenshot. (Feature F03.)

Convex **queries and mutations** run in Convex's V8 runtime and can't call fetch, so:
- keep gremlin-relevant server logic in actions;
- mutation errors are captured client-side by the web SDK (tagged `convex.function`);
- optional (if Anchor upgrades Convex to Pro): enable Convex's built-in Sentry exception reporting
  integration in the dashboard (feature F30).

## Raid lifecycle

1. `raids.create` (mutation) → rate-limit check → inserts the raid + gremlinRuns → schedules `raids.start`.
2. `raids.start` (action) → opens the root span `raid.run` (op `raid`), records `traceId`, then
   for each gremlin schedules `gremlins.execute` staggered by 5–10s.
3. `gremlins.execute` (node action) → POSTs to the worker `/gremlins/:id/attack` (shared-secret auth,
   trace headers) → the worker performs the attack (or starts an Anchor session) → returns `landedAt`.
   Also emits a span event and a Sentry log `gremlin.attack.landed`.
4. The Detection Engine:
   - webhook push → `http.ts /sentry/webhook` → `detection.ingestWebhook` (internal mutation)
   - pull → `detection.poll` (action, self-rescheduling every 10s while the raid is running)
   - on match → `markDetected` sets state, ttd and evidence → for issue-based detections,
     schedules `seer.trigger`.
5. When all gremlins are detected or timed out → `scoring.finalize` → score → `raids.status = done`
   → `coverage` rows updated.
6. Each gremlin auto-reverts its chaos toggle after its window (worker TTL + Convex scheduled revert).

## Chaos toggles

Gremlins that change victim behavior (latency, N+1, cache, flag, cron hang, healthz 503, CPU hog,
broken tool, silent corruption) flip a **toggle with a TTL**. Source of truth: the Convex `flags`
table, so the UI shows "chaos active" live. The worker reads toggles via `ConvexHttpClient`
with a 2s in-memory cache, and toggles auto-expire. Only gremlin attacks can set them (shared secret).

## Deployment

| Piece | Where | Notes |
|---|---|---|
| Convex | Convex Cloud (free) | `npx convex deploy`; env vars via `npx convex env set` |
| Web | Vercel (or Netlify) | `vercel.json` headers: CSP with `report-uri` to Sentry's security endpoint + `Document-Policy: js-profiling` |
| Worker | Railway | Dockerfile, Node 22, start: `node --import ./dist/instrument.js ./dist/index.js` |
| Sentry | sentry.io org, 3 projects + 1 internal integration | see `07_MANUAL_SETUP.md` |
| Anchor Browser | anchorbrowser.io | API key; credits for every participant |

## Environment variables (`.env.example`: names only)

```
# web (Vite)
VITE_CONVEX_URL=
VITE_SENTRY_DSN=
VITE_WORKER_URL=
# build-time (CI / Vercel) for source maps + releases
SENTRY_AUTH_TOKEN=
SENTRY_ORG=
SENTRY_PROJECT=
# convex (npx convex env set …)
SENTRY_DSN=                    # gremlin-convex project DSN
SENTRY_AUTH_TOKEN=             # org token: read issues/events/replays, create alerts, trigger Seer
SENTRY_ORG=
SENTRY_WEB_PROJECT=
SENTRY_WORKER_PROJECT=
SENTRY_WEBHOOK_SECRET=         # internal integration client secret (HMAC)
WORKER_URL=
WORKER_SHARED_SECRET=
# worker
SENTRY_DSN=                    # gremlin-worker project DSN
SENTRY_ENVIRONMENT=
SENTRY_RELEASE=
SENTRY_ACCESS_TOKEN=           # for the Sentry MCP server (stdio)
CONVEX_URL=
WORKER_SHARED_SECRET=
LLM_PROVIDER_API_KEY=          # e.g. XAI_API_KEY or OPENAI_API_KEY, whichever model is used
MODEL_ID=
ANCHOR_API_KEY=                # VERIFY exact var name in Anchor docs
```

## LLM model

Make the model configurable (`MODEL_ID`) through Mastra's model routing. Default to a cheap, fast model.
Keep prompts short and cap tokens per request (the Token Furnace gremlin must be bounded: hard
cap of about 20 tool iterations and a few thousand tokens).
