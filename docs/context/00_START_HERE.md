# START HERE: Gremlin Arena context pack (for Grok Build)

You are building **Gremlin Arena**, a hackathon entry for **Build Break** (buildbreak.sh, run by Convex).
We are going for **one specific prize: the Sentry prize for Week 1 (a Keychron keyboard)**.
The Sentry judge is Sentry's VP of Marketing (Rahul Chhabria). He is judging which project makes the
**deepest, most impressive, most genuinely useful use of Sentry**.

## The one-sentence pitch

> **Gremlin Arena is chaos engineering for your observability: AI "gremlins" attack a live app on purpose,
> and the Arena measures, in real time, whether Sentry caught each attack, how fast, with what evidence,
> and what Seer says the root cause is. It turns every blind spot into a one-click Sentry fix.**

It answers a question every team that runs Sentry has: *"If something breaks right now, will we actually see it?"*

## Read these files in order

| # | File | What it gives you |
|---|------|-------------------|
| 00 | `00_START_HERE.md` | This file. Goals, hard constraints, priorities |
| 01 | `01_HACKATHON_RULES.md` | Build Break rules, required files, how judges verify, submission checklist |
| 02 | `02_PRODUCT_SPEC.md` | What the product is, screens, the gremlin catalog, Detection Score |
| 03 | `03_ARCHITECTURE.md` | Stack, services, Convex schema, data flow, trace propagation, deployment |
| 04 | `04_SENTRY_PLAN.md` | **The most important file.** Every Sentry feature, where it's used and how |
| 05 | `05_BUILD_PLAN.md` | Phased task list with P0/P1/P2 cut lines and the deadline |
| 06 | `06_SUBMISSION_KIT.md` | README template, hackathon.md template, demo script, evidence screenshots |
| 07 | `07_MANUAL_SETUP.md` | Steps only the human (Anhad) can do: accounts, tokens, Sentry UI settings |

## Step 0: official Build Break setup (do this first, before any feature work)

This is the setup prompt from buildbreak.sh, adapted for this project:

1. The official Build Break skill files are already in this pack under
   `.agents/skills/buildbreak/` (and a copy in `.claude/skills/buildbreak/`, which Grok Build discovers) (SKILL.md, references/log-format.md, references/partners.md,
   downloaded Dec 18, 2026). They are already at the repo root; leave them unchanged. If you can't
   find them, download from:
   - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/SKILL.md
   - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/references/log-format.md
   - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/references/partners.md
2. Read SKILL.md and follow it. The folder has no app yet, so start the Convex app first
   (`npm create convex@latest`, React + Vite template; **ask Anhad before running it**), then reshape it
   into the monorepo layout in `03_ARCHITECTURE.md`. The partner stack (Convex, Sentry, Mastra,
   Anchor Browser) has been chosen by Anhad, the builder, so the skill's "don't choose partners for the
   builder" rule is satisfied.
3. Create `hackathon.md` at the repo root **from real repository evidence only** once the scaffold
   exists, and run the skill's "update" action after every meaningful milestone (see `05_BUILD_PLAN.md`).
   Never list a partner before code or config proves it.
4. **Do not commit or push without Anhad's OK.** Show him `hackathon.md` after creating it.

Notes from the skill and its partner list:
- Partner ids: `convex`, `sentry`, `mastra`, `anchorbrowser`.
- Known Mastra signals include `@mastra/core`, `mastra` and `@convex-dev/mastra` (Convex's own Mastra
  component, worth a look but not required).
- The skill ignores agent tooling (`.agents/`, `.claude/`, `convex/_generated/` etc.) as product progress.
- The skill never submits, deploys or commits. Anhad does those.

## Hard constraints (do not violate)

1. **Deadline: Sunday Dec 20, 2026, 11:59 PM Pacific** (= Monday 2:59 AM Eastern, Anhad's timezone).
   Target a submittable build by **Sunday 6 PM Pacific**. Ship P0 first, always keep `main` deployable.
2. **Convex is mandatory** as the backend and real-time state. Use it for real (tables, indexes, queries,
   mutations, actions, HTTP actions, scheduler, crons), not as a token dependency.
3. **The app must be new.** It must be started on or after Dec 14, 2026. Do not import old project code.
4. **Public GitHub repo + live URL** are required for submission.
5. **Partner use is verified from source code and config only** (package names, imports, env var
   names, config files). Docs or README mentions do NOT count. Every Sentry feature we claim
   must exist in code or checked-in config.
6. Keep a **`hackathon.md` build log** at the repo root (format in `01_HACKATHON_RULES.md`).
7. Never commit secrets. Use `.env.example` with variable *names* only.
   Never put real emails/personal data in logs or `hackathon.md`.

## Priorities (in this order)

1. **Sentry depth.** We want a judge to open the repo and think *"they used basically everything Sentry
   has."* Every feature in `04_SENTRY_PLAN.md` gets a real, working use with a reason to exist.
2. **Sentry usefulness.** Each feature must serve the product's purpose (detecting the gremlin),
   not be bolted on. The Detection Matrix in `02_PRODUCT_SPEC.md` ties each gremlin to the Sentry
   feature that is supposed to catch it.
3. **It works live.** A judge visiting the live URL can launch a raid and watch Sentry signals arrive
   in real time, *without* access to our Sentry org (judges can't log in to it, so we mirror the
   evidence in-app).
4. **Polish and story.** Clean UI, a tight 2–3 minute demo video, a README with a Sentry
   coverage table and screenshots.

## Partner stack we claim (Build Break partners)

- **Convex** (required): database, real-time UI, actions, HTTP actions, scheduler, crons
- **Sentry** (target prize): see `04_SENTRY_PLAN.md`
- **Mastra**: the AI agents (ShopBot victim agent, Gremlin Commander, Incident Copilot)
- **Anchor Browser**: real cloud browser sessions that perform UI gremlin attacks (rage clicks etc.),
  which generate real Session Replays. Anchor gives credits to every Build Break participant.

Do not add more partners unless everything P0/P1 is done. Depth over breadth.

## Coding conventions

- TypeScript everywhere, `strict: true`.
- pnpm workspaces monorepo (layout in `03_ARCHITECTURE.md`).
- Every Sentry touchpoint gets a short comment tag `// SENTRY:<feature-id>`, using the IDs from
  `04_SENTRY_PLAN.md` (e.g. `// SENTRY:F07-agent-tracing`). This makes it trivially greppable for
  judges and their review agents. Also generate `docs/SENTRY_COVERAGE.md` from these tags
  (a small script `scripts/sentry-coverage.ts` greps the tags and writes the table with file paths).
- Where an API detail in these docs is marked **VERIFY**, check the current Sentry or Convex docs
  (docs.sentry.io, docs.convex.dev) before coding it. Sentry's SDKs move fast (late 2026).
  Useful agent-oriented docs: https://docs.sentry.io/ai/agent-setup/get-started and
  https://docs.convex.dev/ai/overview
