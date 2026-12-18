# 07: Manual setup (things only Anhad can do)

Grok: when a step below blocks you, stop and ask Anhad to do it, telling him exactly which step.
Never ask him to paste secrets into chat. He sets them as env vars himself.

## Accounts
- [ ] **Sentry**: sign up / use a personal org. **Start the free trial** (Business-level features:
      Seer, higher quotas). The free Developer plan includes Agent Tracing for one user, but Seer needs
      paid-plan credit (Seer Wallet). Confirm Seer is enabled under Settings → Seer.
- [ ] **Convex**: account, create the project via `npm create convex@latest` / `npx convex dev`.
- [ ] **Vercel** (or Netlify) for web, **Railway** for the worker.
- [ ] **Anchor Browser**: account + API key (Build Break gives every builder credits).
- [ ] **LLM provider key** for Mastra (e.g. xAI or OpenAI). Set a spending cap on the key.
- [ ] **GitHub**: create the public repo `gremlin-arena`.

## Sentry configuration
1. Create projects: `gremlin-web` (React), `gremlin-worker` (Node.js), `gremlin-convex` (Node.js). Copy the DSNs.
2. **Auth tokens**:
   - Org auth token for CI (source maps/releases) → `SENTRY_AUTH_TOKEN` in Vercel and GitHub Actions secrets.
   - A token for the Convex backend (read issues/events/replays, write alerts, trigger Seer) with scopes
     `org:read`, `project:read`, `project:write`, `event:read`, `event:write`, `alerts:write`
     (VERIFY the exact scopes) → `npx convex env set SENTRY_AUTH_TOKEN …`
   - A user token for the MCP Copilot (`org:read project:read event:read` minimum) → worker `SENTRY_ACCESS_TOKEN`.
3. **Internal Integration** (Settings → Developer Settings → Custom Integrations → New Internal Integration):
   - Name: "Gremlin Arena Detector"
   - Webhook URL: `https://<convex-deployment>.convex.site/sentry/webhook`
   - Alert Rule Action: ON
   - Webhooks: issue, error, comment, seer (enable what's offered)
   - Permissions: Issue & Event = Read (or Read & Write for Seer), Project = Read
   - Copy the **client secret** → `npx convex env set SENTRY_WEBHOOK_SECRET …`
4. **GitHub integration**: connect the org to the repo; set up code mappings for `apps/web/src`,
   `apps/worker/src`, `convex/`. Needed for Seer, suspect commits and stack-trace links.
5. **Security headers**: copy the `gremlin-web` CSP report URI from Project Settings → Security Headers
   into `vercel.json`.
6. Uptime monitor for the worker `/healthz` (if the API provisioning doesn't work).
7. After deploying: run `pnpm sentry:provision` (alerts, dashboards, ownership, cron configs).

## Convex
- `npx convex env set` for every Convex var in `.env.example`.
- Optional: ask in the Convex Discord `#hackathon` whether Build Break participants can get Convex Pro
  (unlocks the native Sentry exception integration, F30, and log streams).

## Evidence and submission
- Capture the screenshots listed at the end of `04_SENTRY_PLAN.md` from the real Sentry UI.
- Record the demo video (script in `06_SUBMISSION_KIT.md`).
- Submit on buildbreak.sh before **Sun Dec 20, 11:59 PM PT (Mon 2:59 AM ET)**.
- Commit and push only when you're happy with it. The Build Break skill never commits for you.
