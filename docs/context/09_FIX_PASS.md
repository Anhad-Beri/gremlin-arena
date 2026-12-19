# 09: Fix pass (from a full first-time-user test of the live site, Dec 18 evening)

This file overrides earlier docs where they conflict. Priority order: **P0 → P1 → P2**. Do all of it in
one run. Verify each fix on the **live production site** (not just locally) before moving on. Commit after
each group, push, and redeploy at the end. Update README, `hackathon.md` (Build Break skill) and
`docs/SENTRY_COVERAGE.md`.

**Golden rule for this pass: never show a claim the app can't back up.** No "pass" or "Covered" without real
evidence, no "verified" without a real Sentry signal, no green step that didn't happen. A Sentry engineer
will judge this, and a hollow pass is worse than an honest gap.

---

## P0: Broken things (the Sentry story depends on these)

### 1. Browser telemetry never reaches Sentry: the tunnel is blocked by CORS
Console on the live site: `Access to fetch at 'https://kindred-puffin-715.convex.site/sentry/tunnel' from origin
'https://gremlin-arena.vercel.app' has been blocked by CORS policy`. The `gremlin-web` and `gremlin-convex`
projects have **zero events in 24h**. So no browser errors, replays, rage clicks, feedback or web vitals arrive.
- In `convex/http.ts` add an `OPTIONS /sentry/tunnel` route and CORS headers on the `POST` response
  (`Access-Control-Allow-Origin` = the Vercel origin(s) and localhost dev, `Access-Control-Allow-Methods: POST, OPTIONS`,
  `Access-Control-Allow-Headers: Content-Type`). Do the same for any other browser-called HTTP routes.
- Then verify in Sentry (via API) that `gremlin-web` receives an error, a transaction, a replay and web vitals
  from the live site. Also make sure `gremlin-convex` actually gets events from the `"use node"` actions (flush!).

### 2. "Fix it for me" silently does nothing
Clicking it on Silent Saboteur showed no feedback, and **no metric monitor exists** in the org afterward.
This org uses Sentry's **new Monitors API** (`/api/0/organizations/{org}/detectors/` lists `error`,
`issue_stream`, `monitor_check_in_failure` detectors; the legacy `/alert-rules/` endpoint returns **404**).
- Re-implement monitor creation against the new detectors/workflows API (VERIFY in the current docs),
  with a fallback to whatever endpoint the org actually supports. Use it in `fixes.ts` and `sentry:provision`.
- UI: button → "Creating monitor…" → success state with a **link to the new monitor in Sentry** →
  auto-offer **"Re-run Silent Saboteur"** → the lane flips to Detected and the score animates up. On failure, show
  the real error and the manual steps (deep link). Never fail silently.
- Hide "Fix it for me" where no API fix exists (e.g. G09 attack failed should show "Retry" + the real cause).

### 3. Incident Copilot answers "No answer." to everything
Asked "What was the slowest detection?" and "Why did Null Pixie happen and how do I fix it?". Both returned
"No answer.". Find where the error is swallowed (LLM call, Mastra agent, Sentry MCP connection, env var on
Railway) and fix it. Requirements:
- Real answers grounded in this raid's data (`raidEvents`, `gremlinRuns`, evidence) **plus** Sentry MCP tool calls
  (read-only). Stream the response, show "Copilot is checking Sentry… (tool: search_issues)" while tools run, and
  show which Sentry tools it used under the answer.
- If the LLM or MCP is unavailable, say exactly why ("Sentry MCP unreachable: 401 …") and still answer from raid data.
- Suggested-question chips: "Why was X slow?", "How do I fix the blind spot?", "Summarize this raid".
- Keep the chat in its own panel. The detection toasts currently render *under the Ask button* and look like replies:
  move toasts to the corner (sonner).

### 4. Seer never runs ("Explained" step never lights, Seer tab: "Seer has not written a root cause yet")
- Debug `seer.ts` against the live org: confirm the trigger endpoint and response, required scopes, and that
  the GitHub repo `Anhad-Beri/gremlin-arena` is linked (it appears in `/repos/`). Log every call as a `raidEvents`
  line ("Seer: root cause analysis started for issue X").
- Show progress in the lane ("Seer analysing… 40s") and the RCA text in the evidence drawer when it lands.
  If Seer isn't available, the step should say why instead of staying grey forever.

### 5. Evidence drawer is empty
For Null Pixie it shows only the title. Trace: "No trace id yet", Replay: "No replay id yet", Metrics "—",
no links to Sentry. Fix the evidence fetch so a detected gremlin shows: issue title + **"Open in Sentry"** link,
trace id + mini span waterfall + link, replay link (when relevant), last 3 log lines, metric value, Seer RCA.
Move the drawer so it opens **next to/over the lane you clicked** (side sheet), not at the bottom of the page.

### 6. Rage Quitter fails: `Anchor HTTP 402`
- The real error is 402 (payment required, likely no credits on the key), but the report says "needs
  ANCHOR_API_KEY". Show the **actual** error in the diagnosis.
- Add a fallback that always works: if Anchor is unavailable, run the rage-click attack **in the visitor's own
  browser** through a visible embedded panel of the victim shop (`/shop?raid=…`, same origin) that performs the rapid
  clicks on the dead coupon button. That session records a real Replay. Label it ("Running in your browser: Anchor
  unavailable"). Keep Anchor as the primary path when it works.
- Bug: the step tracker lights up **Detected** for a failed attack. A failed lane must show a distinct red "Attack
  failed" path, with no Detected step.

### 7. Hollow passes in the Setup Audit and Pipeline Drill
Current audit marks Echo Chamber, Data Leaker and Ad-Block Ninja "Covered" just because "Issues are arriving".
The drill marks "PII leak: pass" because *"the drill error did not include a card number"*, "Slow span: pass" when
only an error was sent, and Feedback/Metric "pass" without testing anything. Fix it:
- Each audit check must test the **specific capability**: N+1 → performance issues of that type exist or
  performance detection is enabled; Data Leaker → data scrubbing settings/advanced rules (or "Unknown: run the drill");
  Ad-Block → a tunnel is configured (look for events with tunnel/ingest signals) or "Unknown". Use **Unknown** honestly
  when the API can't tell, with the reason.
- Drill steps must actually do the thing: send a real transaction with a slow span; actually include the fake card
  `4242 4242 4242 4242` and a fake email, then **read the stored event back** and check `[Filtered]`; send a real
  feedback event; send a real metric; for the cron check-in, create a temporary monitor (with the write token) or mark
  "Skipped: needs write token" (not "gap"). Each step result: **Pass / Fail / Skipped (why)**, with a link to the event in Sentry.
- Before any check runs, cards must say **"Not checked yet"** (grey), never red "Blind".
- Replace demo-specific wording on BYO cards (e.g. "TypeError issue tagged raid_id") with what we check in *their* org.
- Show a progress bar while the audit runs ("Checking 7 of 18: Rage clicks…"), and show drill results **at the top,
  animated like a raid**, not appended at the bottom of the page.

### 8. Coverage page undermines us
29 of 33 features say "not yet" and F16 says "verified" though no monitor exists. Rework:
- **Verified** only from real evidence. Re-check on page load from the latest raid/drill/audit and from the Sentry API
  (e.g. cron monitors exist → F14 verified; replay found → F08 verified).
- Split the states into **Verified live** (green, with evidence link and timestamp) · **Implemented in code** (with
  file links to GitHub, e.g. `convex/http.ts#L40`) · **Not available on this plan/setup** (with reason). Nothing
  should be a vague "not yet".
- After P0 fixes, run a **full 18-gremlin raid** and get as many features to Verified as possible. Write the results
  into the README table.

---

## P1: First-time-user experience (judges spend about 2 minutes)

### 9. Navigation and the victim shop
- Remove **"Crumb & Co."** from the top nav. Nav = **Test my setup · Demo raid · Coverage · GitHub**.
- The shop is only ever presented as **"the demo target"**:
  - On the Live Raid page, show a **"Demo target: Crumb & Co."** panel with a live embedded view of the shop (iframe or
    preview card) and a badge on whichever part is under attack. Explain in one line: *"A small bakery app we built to be
    broken on purpose. Gremlins attack it; Sentry watches it."*
  - `/shop` itself gets a top banner: *"You're looking at the demo victim app. Gremlins attack it during raids →
    Watch a raid / Back to Gremlin Arena"*.
  - Give the shop its **own warm, light visual style** (cream background, serif headings, product imagery/illustrations, its
    own logo) so it obviously feels like a *different* app from the dark Arena console. Include the ShopBot chat bubble
    visibly (it's part of the attack surface).

### 10. Launching a raid (`/raid/new`)
- Put the actions **at the top**, sticky: a big **"Launch standard raid (6 gremlins, ~2 min)"** primary button,
  "Launch selected (N)", and "Select all". Show the selected count.
- Make cards **visibly selectable** (checkbox/selected state), grouped by category (Crashes · Performance · AI agent ·
  Frontend · Silent & scheduled · Security). Put human-readable "Caught by: Session Replay" text instead of raw `G09 · F08`
  codes (keep codes small and secondary).
- Actually show the pre-flight result on each card (Ready / Likely blind: reason / Can't run: reason), as promised in the header text.

### 11. Live raid: progress and clarity
- **Overall progress bar** in the sticky header: "4 of 6 gremlins resolved · ~45s left", plus a segmented bar (one
  segment per gremlin, colored by outcome) and the elapsed timer. The score animates up as detections land.
- Each lane: an **animated progress rail** along the steps (the active step pulses, done steps get a check), the TTD
  stopwatch counting up live while listening, and a one-line plain-English status ("Waiting for Sentry to index the
  slow span… poll 3"). The current lanes are static text in two colors.
- When the raid finishes: a **summary modal** (score, detected / blind / failed counts, biggest blind spot, buttons:
  "View report", "Fix blind spots", "Run again").
- Webhook indicator: show "Not connected (polling only)" with a tooltip instead of an endless "waiting".

### 12. Landing page
- Fill the empty bottom half: a 3-step **"How it works"** row (Connect → Attack → Fix) with small visuals, and a
  short **"Why"** strip (Sentry only catches what you configure, and Gremlin Arena tests that).
- Make the Hall of Fame feed animate (typewriter / streaming lines) so the page feels alive.
- Make **"Try with the demo org: no token needed"** visible right on the landing page and on **step 1** of `/connect`.
  (It's currently hidden on step 2, after typing an org slug.) Remove the pointless step 3 screen: go straight to the workspace.

### 13. Report page
- Plain-language verdicts ("Detected", "Attack failed", "Blind spot"), not `attack_failed` / `true_blind`; gremlin names
  instead of `G01`; the "Via" column shows the Sentry feature name ("Error monitoring", "Tracing").
- A big score dial at the top and a skeleton while loading (the score briefly rendered as `■■■`).
- "Copy markdown" → also offer a **share link**.

---

## P2: Polish
- Keyboard and command palette: make sure Ctrl/⌘+K works and is discoverable (hint in the header).
- Mobile: the lobby, report and live raid should be usable at 390px wide.
- Light theme check on every page.
- Remove the stray Vercel project `dist` if the CLI allows (else leave it in BLOCKERS.md).

## Manual Sentry steps (Claude/Anhad will do these in the browser, so don't block on them)
Webhook integration "Gremlin Arena Detector" (→ `SENTRY_WEBHOOK_SECRET`), uptime monitor for `/healthz`, the CSP
report URI, and Anchor credits. Code must work with or without them, and the UI must say which is missing.

## Done criteria (verify on production)
1. `gremlin-web` and `gremlin-convex` both show fresh events in Sentry from the live site.
2. Standard raid: 5 genuine detections + Silent Saboteur blind → Fix it for me creates a real monitor → re-run → detected.
3. Copilot gives a real, grounded answer with visible Sentry MCP tool use.
4. Seer RCA appears for at least Null Pixie.
5. Audit and drill show no hollow passes. Every result is Pass / Fail / Unknown / Skipped with a reason and a link.
6. Coverage page: majority "Verified live", the rest "Implemented in code" with file links.
7. A first-time visitor can go Landing → Demo org audit → Demo raid → Report without scrolling to find a button.
Report back: live URLs, what changed, what's still not working (honestly), and the updated BLOCKERS.md.
