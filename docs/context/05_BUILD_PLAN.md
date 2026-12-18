# 05: Build plan (Fri Dec 18 → Sun Dec 20, 2026)

All times are Pacific (PT). Deadline: **Sun 11:59 PM PT**. Target submission: **Sun 6 PM PT**.
Anhad is in Eastern time (PT + 3h).
Always keep `main` deployable. Ship the P0 path end to end first, then widen.
After each phase: run the Build Break skill "update" so `hackathon.md` gets a new entry, and re-run
`scripts/sentry-coverage.ts`.

## Phase 0: Scaffold and wire everything (Fri afternoon/evening) [P0]
1. Step 0 from `00_START_HERE.md` (Convex app, skill files, `hackathon.md` after the scaffold exists).
2. Monorepo: `convex/`, `apps/web`, `apps/worker`, `packages/shared` (pnpm workspaces, TS strict).
3. Convex schema plus components (`@convex-dev/rate-limiter`, `@convex-dev/workpool`). Seed products and reviews.
4. Sentry init in all three runtimes (F01, F02, F03, F09, F10, F18, F21 scrubbers) with release = git SHA.
5. Trace propagation browser → Convex action → worker. **Verify one end-to-end trace in Sentry.**
6. Convex `/sentry/tunnel` (F20) and `/sentry/webhook` with HMAC verification (F23). Test with Sentry's
   "send test webhook" or a real issue.
7. Deploy: Convex prod, web on Vercel, worker on Railway. Health checks green.
8. `ci.yml`: typecheck, build, `@sentry/vite-plugin` source maps and release, deploy marker (F17).

**Exit check:** a button on the web app throws → issue in `gremlin-web` with a readable stack trace →
webhook lands in Convex → the row appears live in the UI.

## Phase 1: Victim app and the first gremlins (Sat morning) [P0]
1. Crumb & Co. shop: catalog (worker, cache spans F05), product page with reviews, cart, checkout
   (Convex action → worker pricing), orders.
2. ShopBot (Mastra) with tools and the refund guardrail. Sentry Mastra integration (F07) and conversation ids.
3. Gremlin executors for P0: G01, G02, G06, G07, G11 (worker endpoints with chaos toggles and TTLs).
4. Raid lifecycle in Convex: create → start → execute → state transitions (real-time).
5. Live Raid page with lanes and a TTD stopwatch.

**Exit check:** launch a raid of G01+G02 from the UI → both lanes go to DETECTED from real Sentry signals.

## Phase 2: Detection Engine, Seer and the Fix loop (Sat afternoon/evening) [P0]
1. `detection.poll` with per-gremlin detector queries (F24) plus webhook matching (F23).
2. Scoring and Raid Report page.
3. Seer trigger, poll and webhooks (F25); show the RCA in evidence cards.
4. Alerts as code (`sentry/alerts/*.json`, `scripts/sentry-provision.ts`) and "Fix in Sentry" for G11 (F16).
5. G09 Rage Quitter through Anchor Browser (F08). Replay forced on for `?raid=` sessions.
6. Incident Copilot (Mastra + remote Sentry MCP, read-only) (F26).
7. Lobby with a live raid feed, demo-safe rate limits, a seeded Hall of Fame raid.

**Exit check:** the Standard Raid (G01 G02 G06 G07 G09 G11) runs end to end. G11 shows BLIND SPOT →
Fix → re-run → DETECTED. Seer RCA appears for G01.

## Phase 3: Widen Sentry coverage (Sun morning) [P1]
In this order (each is small): G08 Broken Tool · G14 Flag Flipper (F13) · G12 Clock Stopper (F14 worker
cron, Convex cron monitor, GitHub scheduled raid) · G15 CPU Hog (F11) · G03 Echo Chamber (F04) ·
G04 Cache Goblin (F05) · G05 Queue Clog (F06) · G10 Script Kiddie (F19 CSP headers) · G16 Data Leaker
(F21 check) · G18 Angry Customer (F12) · dashboards as code (F28) · ownership rules (F29) ·
attachments (F22) · `sentry local` script (F27) · `/coverage` page with live status lights.

## Phase 4: Polish and submit (Sun afternoon) [P0]
1. UI polish: empty states, loading skeletons, mobile-OK lobby, clear copy for judges.
2. README (template in `06_SUBMISSION_KIT.md`), `docs/SENTRY_COVERAGE.md`, architecture image,
   evidence screenshots (Anhad takes them, see the list in `04_SENTRY_PLAN.md`).
3. Final `hackathon.md` update through the skill. Redaction scan.
4. Demo video (script in 06). Anhad records it.
5. Anhad submits on buildbreak.sh (live URL, repo, partners: convex, sentry, mastra, anchorbrowser).
6. Optional: X post and Convex Discord `#hackathon`.

## P2 (only if everything above is done)
G13 Blackout (F15 uptime), G17 Ad-Block Ninja (F20 proof), Bad Deploy (release health regression),
F30 Convex native integration, "Bring your own Sentry org" mode.

## Cut lines if time runs short
- Drop P2 entirely.
- Then drop G05, G04, G03 (keep the instrumentation code for F05/F06 even if the gremlin isn't wired).
- Never drop: F03 trace, F07 agents, F08 replay, F23 webhooks, F25 Seer, F26 MCP, the F16 Fix loop,
  the `/coverage` page, the README coverage table. Those are the win conditions.

## Testing
- Unit: HMAC verification, tunnel DSN allowlist, scoring math, scrubbers (vitest).
- E2E smoke: `scripts/run-raid.ts` launches a raid and asserts the expected detections within the windows
  (also used by the scheduled GitHub Action).
- Before submitting: incognito run on the live URL, then check that Sentry received everything.
