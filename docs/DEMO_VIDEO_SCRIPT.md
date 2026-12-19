# Demo video script (2:30)

Say the quoted lines. Everything else is what to do on screen. The lines add up to about 300 words, a comfortable pace for 2:30.

## Before you record

1. Open https://gremlin-arena.vercel.app in one tab and https://anhad-beri.sentry.io in another. Sign in to Sentry first, so no login page shows up in the video.
2. Use a 1920×1080 window at 110% zoom. Turn off notifications and hide the bookmarks bar.
3. Keep the raid tab in front while the raid runs. The rage clicks happen inside that page.
4. Record in three parts and join them:
   - **Part A:** the raid, about 3 minutes of footage.
   - **Part B:** the fix and the re-run. The alert takes 1 to 7 minutes. Keep the click and the moment it turns green, and cut the wait.
   - **Part C:** the audit, the Copilot, and the Sentry pages.
5. Start a fresh raid for Part A. Every new raid removes the monitor, so the blind spot is there again.

## Script

### 0:00–0:15 · The problem
Screen: landing page.

> "Sentry tells you when something breaks. But would it catch everything that can break? Most teams find out during the incident. Gremlin Arena is a fire drill for your Sentry setup."

### 0:15–0:30 · Audit
Screen: **Test my Sentry setup** → **Skip, use the demo org** → **Run audit**. Scroll slowly past the grades.

> "Connect an org, and it grades eighteen kinds of failure as covered, partial, or blind. A monitor only counts if it's switched on and someone gets the alert. But settings only tell you so much, so let's break something."

### 0:30–1:00 · Raid
Screen: **Demo raid** → **Launch standard raid**. Speed up the footage until the cards turn green.

> "This is a live bakery app. Six gremlins attack it for real: a checkout crash, a slow pricing call, a prompt injection on the support bot, an agent burning tokens, someone rage-clicking a dead button, and one that quietly corrupts order totals."

Point at Null Pixie when it turns green.

> "The crash shows up in seconds, because Sentry pushes it to Convex with a signed webhook. The rest are read back from Sentry's API. Nothing turns green unless Sentry really has it."

### 1:00–1:25 · Evidence and Seer
Screen: click **Null Pixie** → **Seer** tab → **Trace** tab → **Open trace**. In Sentry, show the spans from `gremlin-convex` and `gremlin-worker` together.

> "Every catch comes with evidence. Seer read our code through GitHub and found the real bug: checkout reads the cart without checking that it's there. And this is one trace, from the Convex backend into the worker."

Cut to the agent trace in Sentry for Token Furnace.

> "Here's the support bot burning tokens, with every model and tool call."

### 1:25–2:05 · The blind spot and the fix
Screen: back to the raid. Click **Silent Saboteur**.

> "But this one got through. Customers were charged the wrong total. Nothing crashed, so nobody was told. The number was sitting in Sentry the whole time."

Click **Apply 1 change in Sentry**, then **Re-run Silent Saboteur**.

> "So the arena shows exactly what it would change, I approve it once, and it creates the monitor in Sentry. Same attack again."

Cut to the card turning green. Put the real wait on screen, such as "76 seconds later". The card shows it as TTD.

> "Now it's caught, by the monitor we just made. And if I don't want it, I can undo it."

### 2:05–2:20 · Copilot and coverage
Screen: ask the Copilot **How do I fix the blind spot?** Wait for the answer, about 10 seconds, and cut the wait. Point at the tool calls under it. Then open **Coverage** and scroll.

> "The Copilot is a Mastra agent. It looks things up through Sentry's MCP server, and shows every call it made. And this page asks Sentry, live, which of its features we really use."

### 2:20–2:30 · Close
Screen: the report page with the score.

> "Gremlin Arena. Built on Convex, Sentry, Mastra, and Anchor Browser. Break it on purpose, before it breaks on its own."

## Keep it accurate

- Only say Anchor Browser ran the rage clicks if its credits are active. Until then the page says the clicks run in your own browser, and the video should match.
- The Copilot's Sentry access is read-only. Don't say it fixes anything. The fix button does that.
- Don't say "all 33 features". Read the number on the coverage page that day.
- Seer may show "in an earlier raid" for Null Pixie. It explained that issue once, and the app reuses the answer.
- For a bigger set piece, use **Select all** (18 gremlins). It takes about 6 minutes, because the cron and uptime checks need time to notice.
