# Blockers

The app builds and runs without these. Each one needs a click in a dashboard or a public URL that did not exist yet.

## 1. Sentry internal integration (webhook)

Production Convex site (use this one; the live app talks to prod):

`https://kindred-puffin-715.convex.site/sentry/webhook`

Dev site, if you are testing `npx convex dev`:

`https://calm-schnauzer-205.convex.site/sentry/webhook`

In Sentry (org `anhad-beri`):

1. Settings → Developer Settings → Custom Integrations → New Internal Integration.
2. Name: `Gremlin Arena Detector`.
3. Webhook URL: the Convex site URL above, path `/sentry/webhook`.
4. Alert Rule Action: ON.
5. Webhooks: issue, error, comment, seer. Enable every seer event that is offered (`root_cause_started`, `root_cause_completed`, `solution_completed`, `coding_completed`, `pr_created`, `stopped`).
6. Permissions: Issue & Event Read & Write, Project Read.
7. Copy the client secret and run this yourself (do not paste it into chat):

```bash
npx convex env set --prod SENTRY_WEBHOOK_SECRET <client secret>
```

Until that secret is set, `POST /sentry/webhook` returns 503. Detection still polls the REST API with `SENTRY_AUTH_TOKEN`.

## 2. CSP report URI

`apps/web/vercel.json` sends reports to a placeholder endpoint. In the `gremlin-web` project, open Project Settings → Security Headers, copy the report URI, and replace the `Reporting-Endpoints` value. Add the same URI as a `report-uri` directive on the Content-Security-Policy header.

## 3. GitHub connection for Seer

Connect the Sentry org to the public GitHub repo and set code mappings for `apps/web/src`, `apps/worker/src`, and `convex/`. Seer root cause still runs without this. Suspect commits and stack-trace links need it. Do not turn on Seer AI Code Review (deprecated).

## 4. Anchor Browser (Rage Quitter)

A live standard raid recorded `G09 landed: Anchor HTTP 402`. The attack is scored as "attack failed" and excluded from the score, so it is not a blind spot. Session Replay still has nothing to attach until Anchor accepts the session.

1. Open the Anchor dashboard for the key in `.env.local` and clear the 402 (billing or plan limit).
2. Confirm `ANCHOR_API_KEY` and `WEB_URL=https://gremlin-arena.vercel.app` are set on both Railway and Convex prod (`npx convex env set --prod`).
3. Launch a standard raid and look for a Session Replay that contains the raid id.

## 5. Convex Pro (F30)

The native Convex → Sentry exception integration needs Convex Pro. Ask in the Convex Discord `#hackathon` channel if Build Break includes Pro. If you get it, paste the `gremlin-convex` DSN into Deployment Settings → Integrations.

## 6. Uptime monitor (G13)

`pnpm sentry:provision` ran. Alert rules returned 404, the dashboard returned 400, and uptime returned 405. Create the pricing p95, shopbot token, and checkout.total_mismatch monitors in the Sentry UI from `sentry/alerts/`, and an uptime check for `https://gremlin-arena-production.up.railway.app/healthz`. Silent Saboteur stays the intentional blind spot until that mismatch monitor exists.

## 7. Extra Vercel project

A mistaken CLI deploy created a second Vercel project named `dist`. It is not the live app. Delete `dist` in the Vercel dashboard. The public site is `gremlin-arena`.

## 8. Drill follow-through

Level 2 sends a labeled error on a scoped Node client and searches for it. Creating a temporary cron monitor, waiting out its timeout, deleting it, and triggering Seer on the drill issue are not finished. Those steps stay labeled in the drill report.

## 9. Fix-pass leftovers

- Drill metric step is Skipped. The drill does not yet emit a trace metric and read it back.
- Copilot and Seer were fixed in code and deployed. They were not re-checked on a new production raid in this pass.
- The extra Vercel project `dist` is still there. Delete it in the Vercel dashboard if the CLI cannot.
- A full 18-gremlin raid was not run after the P0 fixes.

## 10. Evidence screenshots

Capture the files listed at the end of `docs/context/04_SENTRY_PLAN.md` into `docs/sentry-evidence/`.
