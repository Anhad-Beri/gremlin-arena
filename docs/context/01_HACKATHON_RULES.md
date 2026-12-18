# 01: Build Break rules and how to maximize our chances

Source: buildbreak.sh, its llms-full.txt, and the official Build Break agent skill
(github.com/waynesutton/buildbreak/tree/main/skills/buildbreak). Checked Dec 18, 2026.

## Event facts

- Build Break is a five-week virtual build event from **Convex**, running Dec 14, 2026 to Jan 15, 2027.
  A new prize unlocks every Monday.
- **Week 1 = Dec 14–20.** Weeks 1–4 close **Sunday 11:59 PM PT**. Weeks unlock Monday 9:00 AM PT.
- Winners announced **Friday, Jan 22, 2027**.
- Solo or teams of **max 2**. 18+. Employees of Convex or partners can't enter.
- **One submission per person/team per week.** You can edit it until the week closes.
- The same app can be entered again in a later week.
- **One prize per project.** A weekly winner can still win the Grand Prize, but can't win another
  weekly prize with the same app.
- **The app must be new** (not started before Dec 14).
- **Requirements:** use Convex + at least one partner, a **public GitHub repo**, a **live URL**.
- Week 1 Sentry prize: **Keychron keyboard** (the site lists it as "Sentry: Keychron keyboard").

## How judging works (what we know)

- "Judges and agents look at each repo and project to confirm the app uses the Build Break partner stack."
  → Assume an **AI agent scans our repo**. Make partner usage blindingly obvious in source and config.
- The Build Break skill's partner rule: known signals like package names and env vars only show where
  to look. **The proof has to be source code or config that uses them. Docs and blog posts don't count.**
- Sentry signals the judge agent looks for: packages `@sentry/*`, env vars `SENTRY_DSN` and `SENTRY_AUTH_TOKEN`.
  → We use many `@sentry/*` packages and both env var names (plus more, see `04_SENTRY_PLAN.md`).
- Sentry judge: **Rahul Chhabria, VP of Marketing at Sentry.** His recent posts are about Seer
  (Sentry's AI debugger) taking actions, Sentry CLI v4 and MCP ("Babysitting the Software Factory", Dec 8, 2026),
  Seer Agent, product analytics from traces, logs and metrics, and monitoring AI systems in production.
  → Our story leans hard into **Seer, MCP, AI agent tracing, logs, metrics, and "agents breaking software"**.

## The competition (Week 1 gallery, checked Dec 18)

- About 12 of 17 entries list Sentry, but **almost all just do error reporting**.
  The most Sentry-focused ones are FixProof (bug-fix verification receipts) and
  Canary (quickstart CI). **Sentry depth and usefulness are how we win.**

## Required repo artifacts

### 1. `hackathon.md` at repo root (public, evidence-based build log)

The official Build Break skill defines the format. Header fields, **in this order**:

```
# <Project name> — Build Break log

- Project: Gremlin Arena
- Event: Build Break
- What it does: <one sentence>
- Live app: <https URL or "not deployed">
- Repo: <https://github.com/... URL>
- Frontend: <e.g. React + Vite on Vercel>
- Convex deployment: <deployment name, or "unknown">
- Components: <Convex components used, or "none">
- Partner stack: convex, sentry, mastra, anchorbrowser
- Convex features: <e.g. schema tables, indexes, queries, mutations, actions, http actions, scheduler, crons>
- Auth: <provider or "none">
- AI models: <provider/model ids>
- Started: 2026-12-18
- Last updated: <UTC date>

## Partner evidence

- Convex: <what the app does with it> (files: convex/schema.ts, convex/raids.ts, ...)
- Sentry: <what the app does with it> (files: apps/web/src/sentry.ts, apps/worker/src/instrument.ts, ...)
- Mastra: <...> (files: ...)
- Anchor Browser: <...> (files: ...)

## Log

### 2026-12-18 · <short SHA or "working tree">
<2–6 lines: what changed>
Files: <proving files>
```

Rules from the skill:
- Partner ids must match the Build Break submit form: `convex`, `sentry`, `mastra`, `anchorbrowser`.
- A partner is never listed on the builder's word alone. Each line needs proving files,
  and a line is removed if its evidence disappears.
- Entries are appended oldest to newest, UTC-dated, about 2–6 lines each. Only add an entry when
  there's new evidence. No duplicates.
- Skip docs-only, generated-file and lockfile-only changes.
- Scan the whole file for personal data (email-shaped text etc.) before saving.
  Replace address-like text with `[redacted inbox]`.
- Install the official skill into the repo: save SKILL.md and its two references into
  `.agents/skills/buildbreak/` (URLs below). Use it to regenerate `hackathon.md` at the end.
  - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/SKILL.md
  - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/references/log-format.md
  - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/references/partners.md

### 2. `README.md`: see the template in `06_SUBMISSION_KIT.md`
It must include: what it does, the live URL, a demo video link, a **"Sentry features used" table**
with file paths, architecture diagram, setup, and screenshots of the Sentry evidence.

### 3. `docs/SENTRY_COVERAGE.md`: auto-generated from `// SENTRY:Fxx` tags (see 00_START_HERE).

### 4. `docs/sentry-evidence/`: screenshots from our real Sentry org (Anhad takes them; see 06).
Judges cannot log in to our Sentry org, so screenshots plus in-app mirrors are the proof.

## Submission checklist (do all before Sunday 11:59 PM PT)

- [ ] Public GitHub repo, `main` branch builds cleanly
- [ ] Live URL works in a fresh incognito window (no login needed to see a demo raid)
- [ ] `hackathon.md` complete and accurate (partner evidence lines point to real files)
- [ ] README with Sentry coverage table, screenshots, video link
- [ ] `.env.example` lists every env var name (no values)
- [ ] Demo video (2–3 min) uploaded (YouTube unlisted or Loom) and linked
- [ ] Sign in on buildbreak.sh → Submit → live URL + repo + partner checkboxes
      (convex, sentry, mastra, anchorbrowser)
- [ ] Post on X tagging @convex, @getsentry, @waynesutton and the Sentry judge, with the demo video (optional but helps)
- [ ] Share in the Convex Discord `#hackathon` channel

## Bonus opportunity (same build, second prize pool)

DEV's **Sentry Agent Tracing Challenge**. Write a DEV post about tracing an AI agent with Sentry
(model calls, tool calls, token usage, what broke, how it was fixed). Due **Dec 27, 2026**.
3 winners × $1,000. Tag `#sentrychallenge`. Our ShopBot + Gremlin Commander + Incident Copilot agent
traces are a perfect fit. Make sure agent tracing is solid (feature F07) so the post writes itself.
