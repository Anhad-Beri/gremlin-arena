# AGENTS.md: Gremlin Arena (Build Break 2026, Sentry track)

This repo is a hackathon entry for **Build Break** (https://buildbreak.sh, run by Convex).
Goal: win the **Week 1 Sentry prize** by making the deepest, most genuinely useful use of Sentry.

## Before doing anything, read the context pack in order
`docs/context/00_START_HERE.md` → `01_HACKATHON_RULES.md` → `02_PRODUCT_SPEC.md` → `03_ARCHITECTURE.md`
→ `04_SENTRY_PLAN.md` → `05_BUILD_PLAN.md` → `06_SUBMISSION_KIT.md` → `07_MANUAL_SETUP.md`.
Re-read `04_SENTRY_PLAN.md` before touching anything Sentry-related.

## Build Break skill (official)
The official Build Break skill is in `.agents/skills/buildbreak/` (copy: `.claude/skills/buildbreak/`).
Follow its SKILL.md for `hackathon.md`: evidence-only, exact header fields, partner ids
`convex, sentry, mastra, anchorbrowser`, redaction scan. Run its update action after every build phase.

## Non-negotiable rules
- Deadline: **Sun Dec 20, 2026, 11:59 PM PT**. Ship P0 end to end first (`05_BUILD_PLAN.md`).
- Convex is the backend. Public repo plus live URL are required. The app must be new (started on or after Dec 14, 2026).
- Partner use is judged from **source code and config only**, never from docs.
- Tag every Sentry touchpoint with `// SENTRY:Fxx-name` (IDs in `04_SENTRY_PLAN.md`).
- Anything marked **VERIFY**: check current docs (docs.sentry.io, docs.convex.dev, mastra.ai/docs,
  docs.anchorbrowser.io) before coding it.
- **Never commit, push or deploy without asking Anhad first.** Never commit secrets. Use `.env.example` names only.
- Ask Anhad before running scaffolding commands (e.g. `npm create convex@latest`) and for any step in
  `07_MANUAL_SETUP.md` (accounts, tokens, Sentry UI settings).

## Commands (update as the repo takes shape)
- Install: `pnpm i`
- Convex dev: `npx convex dev`
- Web dev: `pnpm --filter web dev`
- Worker dev: `pnpm --filter worker dev`
- Sentry coverage index: `pnpm tsx scripts/sentry-coverage.ts`
- Provision Sentry config: `pnpm sentry:provision`

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
