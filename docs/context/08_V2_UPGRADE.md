# 08: V2 upgrade: real design, a live raid you can *see*, and "Test your own Sentry setup"

This file overrides earlier docs wherever they conflict. Three workstreams, in this order:
**A. Bring-your-own Sentry (the product)**, **B. Live raid storytelling**, **C. Visual redesign.**
Deadline unchanged: Sun Dec 20, 11:59 PM PT. Keep `main` deployable, commit after each milestone,
redeploy at the end, update `hackathon.md` via the Build Break skill, and re-run `scripts/sentry-coverage.ts`.

## New positioning (update all copy: landing, README, meta tags)

> **Gremlin Arena: a fire drill for your Sentry setup.**
> Connect your Sentry org and Gremlin Arena audits your setup, fires safe test failures through it, and
> shows exactly which kinds of breakage you'd catch, how fast, and which ones would slip through, with
> one-click fixes. Crumb & Co. is our built-in demo target so anyone can watch a full raid.

Why it matters (use in the README): Sentry only catches what you've configured it to catch.
Sentry's own built-in checks (a test error during onboarding, the SDK connectivity check, alert test
notifications) prove data *arrives*. Nothing tests whether every *kind* of failure would be detected.
Gremlin Arena does.

---

## A. Bring your own Sentry: three levels of testing

A new top-level flow: **"Test my Sentry setup"** (`/connect` → `/workspace/:id`).
Each level builds on the previous one. Ship Level 1 and 2 fully. Ship Level 3 as a real package,
dogfooded by Crumb & Co.

### Workspace and credentials (security matters; Anhad works in security)
- No login system. A **workspace** is created on first visit (`workspaces` table). Its id and a random
  workspace secret are stored in localStorage. The secret is required for every workspace query and
  mutation (pass it as an arg and compare a hash server-side). Add a visible **"Delete workspace and all
  data"** button.
- Users paste their **Sentry org slug** and an **auth token**. Show exact required scopes with a
  "Create token in Sentry" deep link: `https://<org>.sentry.io/settings/account/api/auth-tokens/`.
  Level 1 needs **read-only** scopes only. "Fix in Sentry" asks for an additional `alerts:write` token
  separately, opt-in.
- Encrypt tokens at rest with AES-GCM (WebCrypto) using a key in the Convex env (`TOKEN_ENCRYPTION_KEY`,
  generate it, set it with `npx convex env set`, never commit it). Never return tokens to the client, never log
  them, and scrub them in all Sentry `beforeSend*` hooks.
- Support Sentry regions: detect US/EU from the org (or let the user choose `sentry.io` / `de.sentry.io`).
- Rate-limit every workspace (rate-limiter component).

### Level 1: Setup Audit (token only, zero risk, takes about 20 seconds)
Read the user's org through the Sentry API and grade how well each failure type is covered.
For each project, detect (VERIFY endpoints and queries against the docs):
- Which telemetry has arrived in the last 7 days: errors, transactions/spans, replays, logs, profiles,
  metrics, cron check-ins, uptime checks, user feedback (via stats/Discover/Explore queries per dataset)
- Releases present and source maps/artifact bundles uploaded (readable stack traces?)
- Alert/monitor coverage: issue alerts, metric monitors (latency, error rate, custom metrics), cron
  monitors, uptime monitors, and whether any route to a real destination (Slack/PagerDuty/email/integration)
- Ownership rules and code mappings, plus the GitHub/GitLab integration (suspect commits, Seer)
- Seer enabled? (org setting), AI agent spans present (`gen_ai.*`)?
- Data scrubbing / `sendDefaultPii` signals where detectable, plus inbound filters and spike protection

Output: the **Setup Report**: an overall score, a grid of all failure categories (the same 18 gremlin
types) marked **Covered / Partial / Blind**, each gap with *why it matters*, *the exact fix* (code snippet
for their platform, or a "Create in Sentry" deep link), and where possible **"Fix it for me"**
(creates the monitor/alert via API with the opt-in write token). Shareable read-only report link.
Reuse the gremlin catalog as the taxonomy, so the demo and BYO speak the same language.

### Level 2: Pipeline Drill (adds a project DSN)
Send **clearly labeled synthetic test signals** into the user's project, then watch whether their
Sentry setup reacts. Use a dedicated `environment: "gremlin-drill"` and tags `gremlin_drill: true`,
`drill_id`. Run it from a Convex `"use node"` action with a scoped Sentry client
(`new NodeClient(...)` with its own scope, not the global SDK), so drills never mix with our own telemetry.
Drill steps (each one is a "gremlin", animated exactly like the demo raid):
1. Error event (with a fingerprint) → did an issue get created? Did any issue alert fire? (check
   rule fire history per issue, VERIFY the endpoint)
2. Transaction with a deliberately slow span → visible in traces? Would a latency monitor catch it?
3. Log burst at `error` level → are logs enabled and searchable?
4. Metric spike (`gremlin.drill.metric`) → is there any metric monitor that would catch a spike?
5. Cron check-ins → create a temporary monitor with a 1-minute schedule, send `in_progress` with no
   completion → does Sentry mark it failed/timeout? Delete it after.
6. **PII leak drill**: send a fake card number `4242 4242 4242 4242` and a fake email inside event extra
   data → read the stored event back → **were they scrubbed?** Pass/fail.
7. Feedback event → is it captured and linked?
8. (If Seer is enabled) trigger Seer on the drill issue → did it produce a root cause?

**Cleanup** after every drill: resolve/delete drill issues and temporary monitors (needs write, so
otherwise leave them clearly labeled and tell the user). Show "N test events sent, all labeled
`gremlin-drill`" up front, and require an explicit "Run drill" click with a consent checkbox.

### Level 3: Live Fire (`@gremlin-arena/agent`, installed in the user's own staging app)
A small TypeScript package in `packages/agent` (publish to npm as `gremlin-arena-agent` if possible,
otherwise install from the GitHub repo path; note which in the README):
```ts
import { initGremlinAgent } from "gremlin-arena-agent";
initGremlinAgent({ workspaceToken: process.env.GREMLIN_ARENA_TOKEN, allowInProduction: false });
```
- Polls the Arena (Convex HTTP route `/agent/commands`) for **signed, expiring, scoped** commands, and
  only runs commands signed for this workspace (HMAC with the workspace agent secret).
- Built-in chaos actions that need no code changes from the user: wrap `fetch` to add latency or failures
  for matching URLs for N seconds, throw a tagged error on the next request, emit an error log or metric,
  flip a named flag that the user's code can read with `gremlin.flag("name")`.
- Hard safety rails: refuses to run when `NODE_ENV === "production"` unless `allowInProduction: true`;
  every action auto-expires (max 3 min); a global kill switch from the Arena UI; everything is labeled with tags.
- **Dogfood:** refactor Crumb & Co.'s worker to receive its chaos through this same agent, so the demo
  raid *is* a Level 3 run against our own app. This proves the package works.

### Demo shortcut for judges
On `/connect`: **"Use the Gremlin Arena demo org"** runs Level 1 + 2 against our own `anhad-beri` org
(server-side token, read-mostly) so judges without a Sentry token can see the full BYO flow.

---

## B. Live raid storytelling: make the work visible

The current lane chips ("queued", "landed") don't show that anything is happening. Every raid (demo,
drill or live fire) must narrate itself in real time.

### Data: a `raidEvents` table (Convex, real-time)
`{ raidId, gremlinRunId?, ts, actor: "gremlin" | "arena" | "sentry" | "seer", step, message, featureId?, meta }`
Emit events from every stage: attack prep, fault injected (where and what), victim request sent, the
victim's reaction, **every Sentry API poll** (summarized: "GET issues?query=raid_id:… → 0 matches, retry in
10s"), **every webhook** ("issue.created GREMLIN-WEB-4 via webhook"), evidence fetches (trace, replay,
logs), Seer state changes, scoring, cleanup and revert. Throttle polling events to about 1 per lane per 10s.

### Per-gremlin step tracker (replace the status chip)
Six steps, each with its own timestamp and a live spinner on the active step:
`Arming → Attacking (target + payload) → Impact (what broke) → Sentry listening (webhook + poll
counters) → Detected (which signal, TTD) → Explained (Seer RCA) → Scored`, or a red `Blind spot` branch.
Show a live TTD stopwatch that counts up while Sentry is listening.

### The Live Raid page layout
1. **Header:** raid name, elapsed timer, a live score gauge that fills as detections land, and connection
   indicators ("Webhook ● live", "API poll ● every 10s", "Seer ● ready").
2. **System map** (SVG): Browser → Convex → Worker → LLM, plus Cache, Queue, Cron and Uptime nodes.
   The attacked node pulses red while a gremlin is active, request "packets" animate along the edges,
   and a Sentry "eye" badge lights up on the node where the signal was captured.
   For BYO drills, show the user's project(s) as nodes instead.
3. **Gremlin lanes** with the step tracker. Clicking a lane opens the evidence drawer.
4. **"Sentry live" feed** (right column, terminal-style, monospace, auto-scrolling, pause on hover):
   the `raidEvents` stream color-coded by actor. This is where judges *see Sentry working*.
5. **Evidence drawer** (bottom sheet) with tabs: Issue · Trace (span waterfall mini-render from the API) ·
   Replay (link + thumbnail) · Logs · Metrics sparkline · Seer root cause.
6. **Toasts** when a signal lands ("Sentry caught Molasses in 9.4s via the p95 monitor"), and an end-of-raid
   summary modal with the score and a link to the report.

---

## C. Visual redesign: modern, intentional, not template-looking

The current UI reads as generic. Rebuild it with a real design system. Read the
`frontend-design` guidance if available. Principles:

- **Aesthetic:** "incident command center": calm, precise, data-dense, like Linear meets an
  observability console. No purple gradient blobs, no glassmorphism everywhere, no emoji icons, no
  centered-hero-plus-three-cards template.
- **Type:** Geist (UI) and Geist Mono (data, timers, IDs, the feed) via the `geist` npm package.
  A clear scale (12/13/14/16/20/28/44) with tabular numbers for timers and scores.
- **Color:** near-black base `#0A0A0D`, surfaces `#121218` / `#1A1A22`, hairline borders `rgba(255,255,255,0.07)`,
  text `#EDEDF2` / muted `#8E8EA0`. One brand accent (violet `#7C5CFF`) used sparingly. Semantic
  status colors only: attacking amber `#FFB224`, detected lime `#B4F05A`, blind spot red `#FF5A5A`,
  Sentry activity cyan `#46C8F0`. Also support a light theme.
- **Motion:** `motion` (Framer Motion) for state changes, number tickers, the gauge fill, packet animations
  and lane step transitions. 150–250ms, ease-out. Respect `prefers-reduced-motion`.
- **Interaction:** a command palette (`cmdk`, Ctrl/⌘+K: launch raid, run drill, open report, ask Copilot,
  jump to lane), keyboard shortcuts (R = new raid, 1–9 = focus lane, E = evidence drawer), hover cards on
  gremlins explaining the attack and which Sentry feature should catch it, `sonner` toasts, skeleton loaders,
  empty states with guidance, an optional subtle sound toggle (off by default).
- **Components:** shadcn/ui as the base, restyled to the tokens above (put tokens in CSS variables and the Tailwind
  theme), lucide icons at 16px, 8px spacing grid, radii 8/12.
- **Pages to redesign:** Landing (lead with a live, auto-playing mini raid preview built from the Hall of
  Fame raid's `raidEvents`. Primary CTA "Test my Sentry setup", secondary "Watch a demo raid"), Connect
  wizard (3 steps with scope checklist), Setup Report (score dial, coverage grid of the 18 failure types and
  ~30 Sentry features lighting up, gap cards with Fix buttons, shareable), Live Raid (section B),
  Coverage, and Crumb & Co. (make the bakery look like a real, charming shop: it's also the demo).
- **Quality bar:** responsive (lobby and report usable on mobile), accessible (focus rings, contrast AA,
  aria-live on the feed), Lighthouse ≥ 90 performance on the landing page.

---

## Sentry instrumentation for the new parts (keep the depth story growing)
- Tag new code with `// SENTRY:Fxx` and add new IDs: **F31 Setup Audit via REST API**, **F32 Drill
  client (scoped NodeClient + synthetic events)**, **F33 Agent package telemetry**.
- Trace the audit and drill runs end to end (spans per API call, `drill.id` attributes), log each step,
  and record metrics `audit.duration_ms`, `drill.ttd_ms`, `drill.blind_spots`.
- Add both flows to `/coverage`, the README coverage table and the demo script
  (`06_SUBMISSION_KIT.md`: update the video to show **Connect → Audit → Drill → Fix** first, then the
  demo raid).

## Done criteria
- A visitor can run Level 1 + 2 against the demo org with no token, and against their own org with one.
- `gremlin-arena-agent` is installable and Crumb & Co. uses it.
- Live Raid shows the system map, step trackers, the Sentry live feed and evidence drawer, all updating in real time.
- The new design is applied across every page. No leftover old styles.
- Redeployed, README and `hackathon.md` updated, BLOCKERS.md refreshed.

---

## D. Every failure explains itself: diagnosis + fix (applies to demo raids, drills and live fire)

A lane must never just say "BLIND SPOT". When a gremlin isn't detected, the Arena works out **why** and
tells the user **exactly how to fix it**, then offers to re-run that gremlin to prove the fix.

### 1. Classify every non-detection (show the verdict as a badge)
| Verdict | Meaning | Counts against score? |
|---|---|---|
| **Attack didn't land** | The gremlin itself failed (worker error, Anchor session failed, missing key, timeout) | No: show "Inconclusive", the error, and a Retry button |
| **Arena couldn't verify** | The signal may exist but our check failed (API error, missing token scope, wrong query, rate limit) | No: show the failing query/response and how to fix the token or scope |
| **Recorded, but nobody is told** | Sentry has the data (span, log, metric, replay) but no alert/monitor would notify a human | Partial: half credit |
| **Dropped before storage** | Sent but dropped: sampling, quota/rate limit, inbound filter, spike protection, ad blocker (check dropped-data/client-outcome stats, VERIFY the API) | Yes |
| **Feature not enabled** | e.g. replay sample rate 0, logs off, no tracing, no cron monitor, Seer off, no source maps | Yes |
| **True blind spot** | Nothing anywhere in Sentry | Yes |

### 2. Diagnosis card in the evidence drawer (for every non-green lane)
- **What happened:** a plain-English sentence ("We slowed /api/price by 6s. Sentry recorded the slow span,
  but no latency alert exists, so nobody would have been paged.")
- **Why:** the specific cause found by the checks above, with the evidence (queries run, counts, links).
- **How to fix:** concrete steps, best first:
  1. **"Fix it for me"** when the fix is an API call (create metric monitor / alert / cron monitor / uptime
     monitor, enable a setting), using the opt-in write token.
  2. A **copy-paste code snippet** for the user's platform when it's SDK config (e.g. `replaysSessionSampleRate`,
     `enableLogs: true`, `tracesSampleRate`, `Sentry.withMonitor`, `beforeSend` scrubbing, `tunnel`).
  3. A **deep link** into the exact Sentry settings page when it can only be done in the UI.
- **Re-run this gremlin**: runs just this one and updates the lane live.
- Keep a per-gremlin **"fix playbook"** in `packages/shared/fixes.ts` (verdict → explanation template →
  fix actions per platform) so demo, drill and live fire share it.

### 3. Pre-flight check before every raid/drill
Before launching, run quick checks per selected gremlin (feature enabled? required keys present? monitor
exists? sample rates > 0? webhook connected?) and show **Ready / Will likely be blind (why) / Can't run
(why)** with inline Fix buttons. The user can fix first or launch anyway.

### 4. Fix our own demo first
Debug the current production results before the redesign ships. In the latest Standard Raid, Molasses,
Token Furnace and Rage Quitter showed BLIND SPOT, most likely from Arena-side issues (unprovisioned p95
alert, the gen_ai span detector query, the Anchor/G09 path not confirmed). For each gremlin G01–G18:
confirm the attack lands, confirm the Sentry signal exists, fix the detector query, and provision the
monitors (`pnpm sentry:provision`). The Standard Raid must show genuine detections, plus exactly **one
intentional** blind spot (Silent Saboteur, before its monitor exists) that demonstrates the
diagnosis → Fix → re-run loop. Record the remaining genuine issues in BLOCKERS.md.
