# 06: Submission kit

## README.md template (fill in the real values)

```markdown
# 👾 Gremlin Arena: chaos engineering for your observability

**Does your Sentry setup actually catch what breaks?** Gremlin Arena sends AI "gremlins" to attack a
live app on purpose, then measures in real time whether Sentry caught each attack, how fast, with
what evidence, and what Seer says the root cause is. Every blind spot becomes a one-click Sentry fix.

🔗 Live: <URL> · 🎥 Demo (2:30): <video URL> · Built for Build Break 2026 (Week 1) · Sentry track

## Try it in 30 seconds
1. Open the live URL → **Launch a demo raid**
2. Watch six gremlins attack the Crumb & Co. bakery and Sentry signals light up the lanes
3. Open the report: Detection Score, time-to-detect, Seer root causes, and a blind spot you can fix in one click

## How Sentry powers every part of it
<copy the coverage matrix from 04_SENTRY_PLAN.md; add a "Code" column with file paths>
Auto-generated index of every Sentry touchpoint: docs/SENTRY_COVERAGE.md

## The showpieces
- **One trace from browser → Convex → worker → LLM** (manual trace propagation into Convex actions) <screenshot>
- **Sentry → Convex webhooks** (HMAC-verified) stream detections to every viewer in real time <gif>
- **Seer explains every detection**: root cause pulled through the Issue Fix API and Seer webhooks <screenshot>
- **AI agents attacked and traced**: prompt injection and token burn caught by Agent Tracing <screenshot>
- **Real rage clicks** from an Anchor Browser session → Sentry rage-click issue + Session Replay <screenshot>
- **Fix in Sentry**: the Arena creates the missing metric monitor via the API, re-runs, and the blind spot is gone
- **Incident Copilot**: a Mastra agent using the Sentry MCP server to answer questions about the raid

## Architecture
<diagram from 03_ARCHITECTURE.md as an image>

## Stack (Build Break partners)
Convex (database, real-time, actions, HTTP actions, scheduler, crons, components) · Sentry · Mastra · Anchor Browser

## Local development
pnpm i · npx convex dev · pnpm --filter worker dev · pnpm --filter web dev · `pnpm dev:sentry` (runs `sentry local`)

## Safety
Gremlins only attack our own victim app, auto-revert within 3 minutes, are globally rate-limited,
and PII is scrubbed before it leaves the client (verified by the Data Leaker gremlin).
```

## Demo video script (2:30 max; Anhad records, screen + voice)

1. **0:00–0:20 Connect.** Open **Test my Sentry setup**, choose the demo org, and run the audit. "This is a fire drill for the Sentry setup itself."
2. **0:20–0:40 Drill and fix.** Run the pipeline drill, then point at one gap and the fix card.
3. **0:40–1:05 Launch.** Watch a demo raid. "Six gremlins: a crash, latency,
   a prompt injection on our AI support bot, a token burner, a real browser rage-clicking, and a silent
   data corruptor."
4. **1:05–1:25 Detections stream in.** Point at each lane turning green with its Sentry feature badge
   and TTD. Click G02 → evidence → the single trace from browser to Convex to worker to LLM.
   Click G06 → agent trace with the blocked refund tool call. Click G09 → the replay with rage clicks.
4. **1:20–1:45 Seer.** Open G01's evidence card → Seer root cause pointing at the exact line.
5. **1:45–2:10 Blind spot → fix.** G11 = BLIND SPOT. "No exception, so nothing caught it." Click
   **Fix in Sentry** → monitor created → re-run → DETECTED, score goes up.
6. **2:10–2:25 Copilot + coverage.** Ask the Copilot "what was the slowest detection and why?" (Sentry
   MCP). Flash the `/coverage` page: about 30 Sentry features, all live.
7. **2:25–2:30 Close.** "Gremlin Arena. Break it on purpose, so Sentry's ready when it's not on purpose."

## `hackathon.md` reminders
- Use the exact format from `01_HACKATHON_RULES.md` / the official skill.
- The Partner evidence line for Sentry should list the key files: `apps/web/src/sentry.ts`,
  `apps/worker/src/instrument.ts`, `convex/lib/sentry.ts`, `convex/http.ts`, `convex/seer.ts`,
  `convex/detection.ts`, `apps/worker/src/agents/copilot.ts`, `apps/web/vite.config.ts`,
  `sentry/alerts/*.json`, `.github/workflows/ci.yml`.

## Submission form (buildbreak.sh → Submit)
- Name: Gremlin Arena
- Tagline: "Chaos engineering for your observability: AI gremlins attack, Sentry catches, Seer explains."
- Live URL, GitHub repo URL
- Partners: convex, sentry, mastra, anchorbrowser
- Description: the first paragraph of the README + "Built for the Sentry prize: ~30 Sentry features, each tied to a gremlin it detects."

## X post draft (Anhad: @AnhadBeri)
"I built Gremlin Arena for #BuildBreak: AI gremlins attack a live app and it checks whether @getsentry
catches each one, how fast, and what Seer says the root cause is. Blind spots get fixed in one click.
Built on @convex with Mastra + Anchor Browser. Demo 👇"
(Tag @waynesutton. Attach the video.)

## After Week 1
- Week 2+: the same app can be re-entered for new weekly prizes (only if it didn't already win a weekly prize).
- DEV Sentry Agent Tracing Challenge (due Dec 27): write up the F07 agent traces (ShopBot under
  prompt injection, token burn, broken tool) with screenshots. Tag `#sentrychallenge`.
