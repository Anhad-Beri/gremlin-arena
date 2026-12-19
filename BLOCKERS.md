# Blockers

Each of these needs a person with access to an account. The app runs without them and says so where it matters.

## 1. Connect GitHub to the Sentry org (Seer)

Seer returns HTTP 409 until the org has a GitHub integration. In Sentry: Settings → Integrations → GitHub → Install, and choose `Anhad-Beri/gremlin-arena`. Then add code mappings for `apps/web/src`, `apps/worker/src`, and `convex/`. Leave Seer AI Code Review off.

## 2. Webhook secret

The internal integration "Gremlin Arena Detector" exists and points at `https://kindred-puffin-715.convex.site/sentry/webhook`. Copy its client secret from Settings → Developer Settings, then run:

```bash
npx convex env set --prod SENTRY_WEBHOOK_SECRET
```

Paste the value when asked, so it stays out of the shell history. Until then the webhook answers 503 and detection polls the API.

## 3. Anchor Browser credits (Rage Quitter)

Anchor returns HTTP 402. Claim the Build Break credits for the key in use. Until then the rage clicks run in the visitor's own browser.

## 4. Extra Vercel project

Delete the project named `dist` in the Vercel dashboard. `scripts/deploy-web.mjs` links to `gremlin-arena` by name, so it will not come back.

## 5. Convex Pro (F30)

The native Convex to Sentry exception integration needs Convex Pro.

## 6. Evidence screenshots

Capture the files listed at the end of `docs/context/04_SENTRY_PLAN.md` into `docs/sentry-evidence/`.

## Done

Tunnel CORS, CSP report URI, uptime monitor, monitor creation through the detectors API, drill metric step.
