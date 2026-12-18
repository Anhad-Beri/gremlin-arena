# 04: The Sentry plan (the most important file)

**Goal:** a Sentry judge opens the repo or watches the demo and thinks *"they used essentially all of
Sentry, and every piece has a reason to be there."* The product's whole job (detect gremlins) is
built out of Sentry features, so depth and usefulness are the same thing here.

Rules:
- Every feature below gets a real implementation, tagged in code with `// SENTRY:Fxx-short-name`.
- Every feature has a **"why it's here"** tied to a gremlin or to the Arena's workflow. Say it in the README.
- Every feature has a **proof**: code/config in the repo, plus a screenshot in `docs/sentry-evidence/`.
- Things that can only be configured in the Sentry UI are **also captured as config-as-code** in
  `sentry/` and applied by `scripts/sentry-provision.ts` through the Sentry API wherever an API exists.
  That way the evidence lives in the repo (judging agents only trust code and config).
- **VERIFY** = check the current docs before coding. SDK versions are late-2026: `@sentry/react` and
  `@sentry/node` v10/v11. Sentry's Mastra integration needs `@sentry/node` ≥ 11.

## Sentry org layout

- Org: Anhad's personal org (start the free trial so Business features and Seer are available; see `07_MANUAL_SETUP.md`)
- Projects: `gremlin-web` (React), `gremlin-worker` (Node), `gremlin-convex` (Node, Convex actions)
- One **Internal Integration** "Gremlin Arena Detector" with webhooks → Convex `/sentry/webhook`
- GitHub integration connected to the public repo (for Seer, suspect commits, code mappings)

## Packages we use (judging agents grep for `@sentry/*`)

`@sentry/react`, `@sentry/node`, `@sentry/profiling-node`, `@sentry/vite-plugin`, `@sentry/cli`
(or the v4 `sentry` CLI package; VERIFY the package name), `@sentry/mcp-server` (or remote MCP),
`@sentry/api` (typed API client, if it fits; VERIFY), plus Mastra's Sentry hookup.
Env var names used in code and config: `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`,
`SENTRY_PROJECT`, `SENTRY_RELEASE`, `SENTRY_ENVIRONMENT`, `SENTRY_ACCESS_TOKEN`, `SENTRY_WEBHOOK_SECRET`.

---

## Feature catalog

Legend: **Where** = files · **Gremlin** = which attack it detects · **Pri** = P0/P1/P2

### F01: Error monitoring and Issues (P0)
- **Why:** the baseline detector (G01 Null Pixie, G06, G08, G14).
- **How:** `captureException` everywhere a gremlin can break things; rich `setTag`
  (`raid_id`, `gremlin_id`, `convex.function`, `victim.area`), `setContext("raid", {...})`,
  `setUser({ id: anonVisitorId })` (no email), breadcrumbs for gremlin steps.
  **Custom fingerprinting** so each gremlin groups into its own clean issue:
  `scope.setFingerprint(["gremlin", gremlinId, "{{ default }}"])`.
  `captureMessage` (level `warning`) for non-exception signals like "refund blocked by guardrail".
- **Where:** `apps/web/src/sentry.ts`, `apps/worker/src/lib/sentryScope.ts`, `convex/lib/sentry.ts`.

### F02: React error handling (P0)
- **Why:** the victim UI must not white-screen. Errors get captured with component stacks.
- **How:** React 19: `createRoot(el, { onUncaughtError: Sentry.reactErrorHandler(), onCaughtError: Sentry.reactErrorHandler(), onRecoverableError: Sentry.reactErrorHandler() })`,
  plus `<Sentry.ErrorBoundary fallback={<GremlinGotYou/>} showDialog={false}>` around the shop routes.

### F03: Distributed tracing across browser → Convex → worker → LLM (P0, showpiece)
- **Why:** proves *where* a gremlin hurt (G02 Molasses shows exactly which hop slowed down).
- **How:** `reactRouterV7BrowserTracingIntegration`, `tracePropagationTargets: [WORKER_URL, /\.convex\.(cloud|site)/]`.
  Explicit propagation into Convex actions via an `_trace` arg plus `Sentry.continueTrace` (see `03_ARCHITECTURE.md`).
  Custom spans: `raid.run` (op `raid`), `gremlin.execute` (op `gremlin`), `detection.poll`, `seer.trigger`,
  with attributes `raid.id`, `gremlin.id`, `gremlin.window_ms`.
  The worker continues traces automatically (Hono/HTTP instrumentation, VERIFY the Hono setup helper).
- **Proof screenshot:** one trace waterfall spanning all hops.

### F04: Performance issues, Web Vitals and frontend insights (P1)
- **Why:** G03 Echo Chamber should produce an automatic **"N+1 API Call"** performance issue; G02 can
  create slow-HTTP or consecutive-HTTP style issues; Web Vitals (LCP, INP, CLS) show on shop pages.
- **How:** make the N+1 path real (sequential `fetch` per product price from the browser to the worker
  with near-identical URLs) so Sentry's detector can fire. Keep normal mode batched.
  VERIFY the current detection thresholds for N+1 API calls.

### F05: Caches insight (P1)
- **Why:** G04 Cache Goblin wrecks the catalog cache, and the cache hit rate should visibly drop.
- **How:** in `apps/worker/src/victim/catalog.ts`, wrap cache reads and writes in spans with op `cache.get` / `cache.put`
  and attributes `cache.key`, `cache.hit`, `cache.item_size`. VERIFY attribute names in the Caches module docs.

### F06: Queues insight (P1)
- **Why:** G05 Queue Clog floods fulfillment jobs, so queue latency should spike.
- **How:** the producer (Convex action enqueuing into the workpool) gets a span with op `queue.publish`. The consumer
  (job action that calls the worker) gets a span with op `queue.process`, with attributes
  `messaging.destination.name="fulfillment"`, `messaging.message.id`, `messaging.message.receive.latency`,
  `messaging.message.retry.count`. Propagate trace data in the job payload. VERIFY the Queues docs.

### F07: AI Agent Tracing (P0, showpiece, also our DEV challenge entry)
- **Why:** G06 Prompt Injector, G07 Token Furnace and G08 Broken Tool are AI-agent failures. Sentry's
  agent tracing shows the agent run, every model call, every tool call, tokens and cost.
- **How:** three Mastra agents in the worker: **ShopBot** (victim), **Gremlin Commander**, **Incident Copilot**.
  Use Sentry's **built-in Mastra integration** (requires `@sentry/node` ≥ 11 and `@mastra/observability`,
  with Sentry preloaded before Mastra loads). Don't also add the older `@mastra/sentry` exporter,
  because the docs say it conflicts. VERIFY the integration name and setup at
  docs.sentry.io/platforms/javascript/guides/mastra/. Expected span ops: `gen_ai.invoke_agent`,
  `gen_ai.chat`, `gen_ai.execute_tool`, plus `workflow.*` for Mastra workflows.
  - **Conversations:** set a stable conversation id per ShopBot chat session and per Copilot thread
    (the "Tracking Conversations" section of Sentry's agent tracing docs, VERIFY the attribute/API).
  - Add a **guardrail** step in ShopBot: `issueRefund` requires a signed order token. When the
    injected instruction tries to call it, the tool span is marked failed with `tool.success=false`,
    a warning log is emitted and `captureMessage("Prompt injection blocked")` is sent with the gremlin fingerprint.
  - Token Furnace: a bounded loop (max 20 tool iterations), so token usage spikes but costs stay capped.
  - Privacy: `recordInputs/recordOutputs` on, but run the scrubbers from F21 (no PII in prompts).
- **Proof screenshots:** AI Agents dashboard, one agent trace with tool calls, token usage chart.

### F08: Session Replay with frustration signals (P0)
- **Why:** G09 Rage Quitter (an Anchor Browser session) rage-clicks the dead "Apply coupon" button.
  Sentry should create a **rage click issue** linked to the replay. G18 feedback links to replays too.
- **How:** `replayIntegration({ maskAllText: true, unmask: [".product-name", ".price"], networkDetailAllowUrls: [WORKER_URL] })`.
  `replaysSessionSampleRate: 0.2`, `replaysOnErrorSampleRate: 1.0`. When the URL has `?raid=…`,
  force-record the session (VERIFY the API: `getReplay()?.start()` or `flush()`).
  Rage click = 3+ clicks within 7s on an element with no DOM reaction, so make the coupon button
  truly "dead" during the gremlin window.
- The Arena shows the replay id and link (and a thumbnail screenshot captured by Anchor).

### F09: Structured Logs (P0)
- **Why:** G11 Silent Saboteur throws no exception, so only logs and metrics see it. Also the Arena's own
  audit trail ("gremlin landed", "detection matched").
- **How:** `enableLogs: true` in all three SDKs. `Sentry.logger.info(Sentry.logger.fmt\`Gremlin ${id} landed on ${target}\`, { raid_id, gremlin_id })`.
  `consoleLoggingIntegration({ levels: ["warn","error"] })` in the browser. Logs are trace-connected,
  so they appear in the trace view. Use `beforeSendLog` to scrub.
- In the Arena evidence panel, show the 3 most recent log lines for the gremlin (pulled through the API).

### F10: Application Metrics (P0)
- **Why:** G11 (`checkout.total_mismatch`), G07 (`shopbot.tokens`), G04 (`catalog.cache.miss`), and the Arena's own KPIs.
- **How:** `Sentry.metrics.count("gremlin.attack", 1, { attributes: { gremlin_id } })`,
  `Sentry.metrics.distribution("detection.ttd_ms", ttd, { attributes: { gremlin_id, detected_via } })`,
  `Sentry.metrics.gauge("raid.active_gremlins", n)`,
  `Sentry.metrics.count("checkout.total_mismatch", 1, { attributes: { raid_id } })`. VERIFY the
  signature of the current trace-connected metrics API.

### F11: Profiling, browser and Node (P1)
- **Why:** G15 CPU Hog. The flame graph should point straight at `scoreRecommendations()`.
- **How:** worker: `@sentry/profiling-node` with `nodeProfilingIntegration()`, `profileSessionSampleRate: 1.0`,
  `profileLifecycle: "trace"` (VERIFY). Browser: `browserProfilingIntegration()` plus the
  `Document-Policy: js-profiling` response header in `vercel.json`.

### F12: User Feedback (P1)
- **Why:** G18 Angry Customer submits feedback on a broken page. Also real visitors can report
  "this detection looks wrong", sent with `Sentry.captureFeedback({ message, associatedEventId })`.
- **How:** `feedbackIntegration({ colorScheme: "system", triggerLabel: "Report a gremlin", enableScreenshot: true })`.
  Feedback issues fire `issue.created` webhooks (category FEEDBACK), which the Detection Engine matches.

### F13: Feature Flags context (P1)
- **Why:** G14 Flag Flipper turns on the buggy `new-checkout` variant. Errors carry the flag evaluations,
  so the issue shows which flag was on.
- **How:** browser `featureFlagsIntegration()`. On every flag read from Convex, call
  `getIntegrationByName("FeatureFlags")?.addFeatureFlag("new-checkout", isBuggy)`. Do the same on the
  worker if the Node SDK supports it (VERIFY). Flags live in Convex, so flips are real-time.

### F14: Cron Monitoring (P1)
- **Why:** G12 Clock Stopper makes `inventory-sync` hang, so Sentry should report a timeout or missed check-in.
- **How (3 places, which is depth):**
  1. Worker: `node-cron` job instrumented with Sentry (`nodeCronIntegration` or
     `Sentry.cron.instrumentNodeCron`, VERIFY which is current), plus `Sentry.withMonitor("inventory-sync", fn, { schedule: { type: "crontab", value: "*/5 * * * *" }, checkinMargin: 1, maxRuntime: 2, timezone: "UTC" })`
     to upsert the monitor config from code.
  2. Convex cron `raid-janitor`: its node action wraps the job in `Sentry.withMonitor("convex-raid-janitor", …)`.
  3. GitHub Actions `scheduled-raid.yml` (every 6h) runs a raid through the CLI monitor wrapper
     (`sentry-cli monitors run scheduled-raid -- node scripts/run-raid.js`, VERIFY under CLI v4).

### F15: Uptime Monitoring (P2)
- **Why:** G13 Blackout makes `/healthz` return 503.
- **How:** create the uptime monitor for `${WORKER_URL}/healthz` via the API in `scripts/sentry-provision.ts`
  (config in `sentry/uptime.json`, VERIFY the endpoint). Otherwise create it in the UI and screenshot it.
  Uptime checks are slow-ish, so give G13 a 5-minute window.

### F16: Alerts and Monitors as code (P0)
- **Why:** the "Fix in Sentry" loop. Blind spots get fixed by creating the missing monitor or alert through the API.
- **How:** `sentry/alerts/*.json` (p95 pricing latency, `checkout.total_mismatch > 0`,
  `shopbot.tokens` per minute, error spike on `gremlin-web`), applied by `scripts/sentry-provision.ts`.
  Every alert's action is "send to the Gremlin Arena Detector integration" (webhook).
  `convex/fixes.ts` creates the specific missing monitor on demand. VERIFY whether the org uses the
  new Monitors/Alerts API (detectors and workflows) or the legacy `alert-rules` endpoints, and implement
  whichever is live.
- **Demo:** run G11 with no monitor → BLIND SPOT → click "Fix in Sentry" → monitor created → re-run → DETECTED.

### F17: Releases, source maps, commits, deploys and Release Health (P0)
- **Why:** readable stack traces for Seer and humans, suspect commits, a crash-free sessions chart per release.
- **How:** `@sentry/vite-plugin` in `apps/web/vite.config.ts` (uploads source maps, creates the release,
  associates commits, injects the release name). The worker builds with `tsc` plus source maps uploaded by the
  CLI in CI. `ci.yml` adds a **deploy marker** for each environment. Release name = `gremlin-arena@<git sha>`
  in all three SDKs, so one release spans the whole stack. Browser sessions give Release Health.
- (P2) G-bonus "Bad Deploy": a canary build path that crashes, shown as a drop in crash-free sessions.

### F18: Environments, sampling and dynamic context (P1)
- **How:** `environment` = `production` / `preview` / `development`. `tracesSampler`: 1.0 for raid
  traffic (`raid_id` present), 0.3 otherwise. `inheritOrSampleWith` for propagated traces (VERIFY).
  This shows sensible cost control, which matters for a real product.

### F19: Security Policy (CSP) reporting (P1)
- **Why:** G10 Script Kiddie posts a review with an inline script. The CSP blocks it and **Sentry
  receives the violation report**.
- **How:** `vercel.json` header `Content-Security-Policy: script-src 'self' …; report-uri <Sentry security endpoint for gremlin-web>; report-to csp-endpoint`
  plus `Reporting-Endpoints`. Get the endpoint from Project Settings → Security Headers.
  Reviews render as text (no XSS), but the gremlin also tries an injected `<script>` element
  through a deliberately unsafe "preview" path so the CSP fires.

### F20: Tunneling through Convex (P1)
- **Why:** ad blockers drop requests to `*.sentry.io`. Our events survive because they go through our
  own Convex HTTP endpoint (G17 Ad-Block Ninja proves it).
- **How:** `convex/http.ts` route `POST /sentry/tunnel`: read the envelope, parse the first line's `dsn`,
  **allowlist** our host and project IDs, then forward to `https://<host>/api/<projectId>/envelope/`.
  The browser uses `tunnel: CONVEX_SITE_URL + "/sentry/tunnel"`.

### F21: Privacy, data scrubbing and safe AI telemetry (P1)
- **Why:** G16 Data Leaker tries to send a fake card number and email. The Arena **verifies they arrive
  as `[Filtered]`** ("PII blocked ✓"). Shows we take security seriously.
- **How:** `sendDefaultPii: false`. `beforeSend`/`beforeSendLog`/`beforeSendSpan` scrubbers (card-like
  numbers, emails, tokens) in `packages/shared/scrub.ts`, reused by all SDKs. Server-side Advanced Data
  Scrubbing rules in `sentry/data-scrubbing.json`, provisioned via the API (VERIFY) or set in the UI.
  Use test card `4242 4242 4242 4242` only.

### F22: Attachments (P2)
- **How:** the worker attaches `raid-manifest.json` (gremlin config, timings, chaos toggles) to the
  gremlin's error event: `Sentry.getCurrentScope().addAttachment({ filename, data, contentType: "application/json" })`.

### F23: Integration Platform webhooks into Convex (P0, showpiece)
- **Why:** real-time detection. Sentry *pushes* to the Arena, and Convex streams it to every viewer instantly.
- **How:** an Internal Integration subscribed to `issue`, `error`, `event_alert` / `metric_alert`
  ("alert rule action" on), `comment`, and `seer`. `convex/http.ts` route `POST /sentry/webhook`:
  - read the raw body, verify the `Sentry-Hook-Signature` header (HMAC-SHA256 of the raw body using the
    integration's client secret, hex) with `crypto.subtle`, using a constant-time compare
  - dedupe on the `Request-ID` header, branch on the `Sentry-Hook-Resource` header
  - store in `sentrySignals`, match to a raid/gremlin, call `detection.markDetected`
  - Sentry retries only a few times, so return 200 fast and do the work in a scheduled function.

### F24: Sentry REST API (the Detection Engine's eyes) (P0)
- **Why:** pull signals that don't have webhooks: spans, replays, logs, metrics, cron check-ins, CSP reports.
- **How:** `convex/detection.ts` polls while a raid runs. One detector query per gremlin lives in
  `packages/shared/gremlins.ts`. Endpoints to use (all VERIFY): org issues search with `query=raid_id:<id>`,
  latest event for an issue (to read tags and evidence), Explore/Discover events for the spans and logs
  datasets, the replays list with `count_rage_clicks:>0`, the trace endpoint for a trace id, and
  cron monitor check-ins. Consider the typed `@sentry/api` client.

### F25: Seer: root cause and fixes (P0, showpiece, the judge's favorite topic)
- **Why:** detection is half the story. For every issue a gremlin creates, the Arena asks Seer *why*
  and shows the root cause beside the evidence. Evidence score includes "Seer RCA ✓".
- **How:**
  - `convex/seer.ts`: `POST /api/0/organizations/{org}/issues/{issue_id}/autofix/` to start an Issue Fix
    run (scope `event:write`), then poll `GET` on the same path for state (root cause analysis,
    solution, code changes). The docs call this endpoint experimental.
  - Subscribe to `seer` webhooks: `seer.root_cause_started`, `seer.root_cause_completed`,
    `seer.solution_completed`, `seer.coding_completed`, `seer.pr_created`, `seer.stopped`.
    Note Sentry's Dec 15, 2026 changelog: from Jan 12, 2027 orgs move to a new Autofix flow.
    `root_cause_completed` gains a `cause` field and can arrive more than once (treat the latest as
    current), and `seer.stopped` explains early stops. Handle both payload shapes.
  - Connect the GitHub repo so Seer can read code. In the demo, show Seer's RCA for G01 pointing at the real line.
  - **Seer Agent** (GA Dec 2026) in the Sentry UI: use it to build the "Gremlin Arena Resilience" dashboard and
    tune a noisy alert. Screenshot both. Optionally hand one RCA to a coding agent (Claude/Cursor
    integration) to open a fix PR. Screenshot that too.
  - Seer bills from a usage-based Seer Wallet (paid plans include $5/month of credit). Rate-limit Seer
    triggers to 1 per gremlin per raid, and only for issue-producing gremlins.
  - Do NOT use Seer AI Code Review. It was deprecated on Dec 8, 2026.

### F26: Sentry MCP server in the Incident Copilot (P0)
- **Why:** the Copilot answers natural-language questions about the raid using Sentry's own tools.
  That's "driving Sentry from other agents", which is exactly what Sentry is pushing.
- **How:** Mastra `MCPClient` (`@mastra/mcp`) connected to the **remote** Sentry MCP server
  `https://mcp.sentry.dev/mcp` with header `Authorization: Sentry-Bearer ${SENTRY_ACCESS_TOKEN}`
  (no OAuth dance needed). Restrict skills via query, e.g. `?skills=inspect` (read-only, so judges can't
  change our org). Fallback: stdio `npx @sentry/mcp-server@latest --access-token=…`.
  The Copilot's own runs are traced by F07, so MCP tool calls show up as `gen_ai.execute_tool` spans. Meta!

### F27: Sentry CLI v4 and `sentry local` (P1)
- **How:** add the new `sentry` CLI as a devDependency (`npm install sentry`, VERIFY). Scripts:
  - `"dev:sentry": "sentry local"`: local dev server so SDK events, traces and logs are inspectable without a DSN.
    Document in the README "Local development" section.
  - `"sentry:api": "sentry api"` is used in `scripts/sentry-provision.ts` or replaced by fetch.
  - CI: release finalize and deploy markers (F17), cron wrapper (F14).
- The CLI ships agent skills; mention in the README that the repo's coding agent used them.

### F28: Dashboards as code (P1)
- **How:** `sentry/dashboards/resilience.json` (widgets: detections by gremlin, TTD p50/p95 distribution
  from F10, AI token usage, rage clicks, cron health, crash-free sessions) provisioned through the dashboards
  API (VERIFY). Also build one widget via Seer Agent (F25) for the screenshot.

### F29: Ownership rules, code mappings, suspect commits, issue linking (P1)
- **How:** `sentry/ownership.txt` (e.g. `tags.gremlin_id:G06 #security-team`,
  `path:apps/worker/src/agents/* #ai-team`) provisioned with the project ownership API (VERIFY).
  The GitHub integration gives code mappings, suspect commits and stack-trace linking (set up in the UI).
  "Create GitHub issue" from a blind-spot issue, screenshot it.

### F30: Convex's native Sentry integration (P2, only if Convex Pro is available)
- Convex Pro deployments can report exceptions from all Convex functions to Sentry by pasting a DSN in
  Deployment Settings → Integrations. If Anhad can get Pro (ask in the Convex Discord whether hackathon
  credits exist), enable it for `gremlin-convex` and note it in the README.

---

## Coverage matrix (copy into the README and the `/coverage` page)

| ID | Sentry feature | Used for | Gremlins |
|----|----------------|----------|----------|
| F01 | Issues, tags, context, fingerprints | baseline detection | G01 G06 G08 G14 |
| F02 | React error handling | resilient victim UI | G01 |
| F03 | Distributed tracing (browser→Convex→worker→LLM) | locate the slow or broken hop | G02 |
| F04 | Performance issues and Web Vitals | N+1 and slow HTTP auto-detection | G02 G03 |
| F05 | Caches insight | cache sabotage | G04 |
| F06 | Queues insight | queue flood | G05 |
| F07 | AI Agent Tracing and Conversations | agent attacks, token burn | G06 G07 G08 |
| F08 | Session Replay and rage clicks | UI frustration | G09 G18 |
| F09 | Logs | silent failures, audit trail | G11 G06 |
| F10 | Metrics | silent corruption, TTD stats | G11 G07 G04 |
| F11 | Profiling | CPU hotspots | G15 |
| F12 | User Feedback | human signals | G18 |
| F13 | Feature Flags | bad flag rollouts | G14 |
| F14 | Crons | stuck jobs | G12 |
| F15 | Uptime | outages | G13 |
| F16 | Alerts and Monitors as code | "Fix in Sentry" loop | G02 G07 G11 |
| F17 | Releases, source maps, commits, deploys, Release Health | readable traces, regressions | all |
| F18 | Environments and sampling | cost control | all |
| F19 | CSP reporting | XSS attempts | G10 |
| F20 | Tunnel via Convex | ad-blocker resilience | G17 |
| F21 | Data scrubbing | PII leak prevention | G16 |
| F22 | Attachments | raid manifests | G01 |
| F23 | Integration Platform webhooks | real-time push detection | all |
| F24 | REST API | pull detection | all |
| F25 | Seer: Issue Fix, Seer Agent, coding agents | root cause for every detection | G01 G06 G08 G14 |
| F26 | Sentry MCP | Incident Copilot | all |
| F27 | Sentry CLI v4 and `sentry local` | dev loop, CI | n/a |
| F28 | Dashboards as code | resilience dashboard | all |
| F29 | Ownership, suspect commits, GitHub | routing, accountability | all |
| F30 | Convex native Sentry integration | Convex function errors | optional |

## Evidence screenshots Anhad must capture (save to `docs/sentry-evidence/`)

`01-trace-waterfall.png` (F03), `02-ai-agents-dashboard.png` and `03-agent-trace-tools.png` (F07),
`04-replay-rage-click.png` (F08), `05-logs-explorer.png` (F09), `06-metrics.png` (F10),
`07-profile-flamegraph.png` (F11), `08-feedback.png` (F12), `09-issue-with-flags.png` (F13),
`10-crons.png` (F14), `11-uptime.png` (F15), `12-alert-created-by-arena.png` (F16),
`13-release-health.png` (F17), `14-csp-report.png` (F19), `15-scrubbed-event.png` (F21),
`16-seer-rca.png` and `17-seer-agent-dashboard.png` (F25), `18-copilot-mcp.png` (F26),
`19-resilience-dashboard.png` (F28), `20-suspect-commit.png` (F29), `21-caches.png`, `22-queues.png`,
`23-n-plus-one-issue.png`.
