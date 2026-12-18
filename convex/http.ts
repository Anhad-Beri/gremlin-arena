import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { projectIdFromDsn, tunnelEnvelopeUrl } from "../packages/shared/src/tunnel";
import { hmacSha256Hex, safeEqual } from "../packages/shared/src/hmac";
import { scrubString } from "../packages/shared/src/scrub";

const http = httpRouter();

function allowedProjects() {
  const fromEnv = (process.env.SENTRY_PROJECT_IDS ?? "")
    .split(",")
    .map((item: string) => item.trim())
    .filter(Boolean);
  const derived = [process.env.SENTRY_DSN, process.env.SENTRY_DSN_WEB, process.env.SENTRY_DSN_WORKER]
    .map((dsn) => projectIdFromDsn(dsn))
    .filter((id): id is string => Boolean(id));
  return [...new Set([...fromEnv, ...derived])];
}

http.route({
  path: "/sentry/tunnel",
  method: "POST",
  handler: httpAction(async (_ctx, request) => {
    // SENTRY:F20-tunnel
    const body = await request.arrayBuffer();
    const text = new TextDecoder().decode(body);
    const header = text.split("\n")[0] ?? "";
    let dsn = "";
    try {
      dsn = String((JSON.parse(header) as { dsn?: string }).dsn ?? "");
    } catch {
      return new Response("bad envelope", { status: 400 });
    }
    const target = tunnelEnvelopeUrl(dsn, allowedProjects());
    if (!target) return new Response("dsn not allowed", { status: 403 });
    const upstream = await fetch(target, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body,
    });
    return new Response(await upstream.text(), { status: upstream.status });
  }),
});

http.route({
  path: "/sentry/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // SENTRY:F23-webhooks
    const raw = await request.text();
    const secret = process.env.SENTRY_WEBHOOK_SECRET;
    if (!secret) return new Response("webhook secret is not configured", { status: 503 });
    const signature = request.headers.get("sentry-hook-signature") ?? "";
    const digest = await hmacSha256Hex(secret, raw);
    if (!safeEqual(digest, signature)) return new Response("invalid signature", { status: 401 });
    const requestId = request.headers.get("request-id") ?? undefined;
    const resource = request.headers.get("sentry-hook-resource") ?? "unknown";
    let payload: { action?: string; data?: Record<string, unknown> } = {};
    try {
      payload = JSON.parse(raw) as typeof payload;
    } catch {
      return new Response("bad json", { status: 400 });
    }
    const issue = payload.data?.issue as { id?: string; title?: string } | undefined;
    const summary = scrubString(String(issue?.title ?? payload.action ?? resource)).slice(0, 300);
    const signalId = await ctx.runMutation(internal.detectionMutations.record, {
      source: "webhook",
      resource,
      summary,
      sentryIssueId: issue?.id ? String(issue.id) : undefined,
      requestId,
      raw: scrubString(raw).slice(0, 2000),
      gremlinId: "pending",
    });
    if (signalId) await ctx.scheduler.runAfter(0, internal.detection.ingestWebhook, { signalId });
    if (resource === "seer") {
      const data = payload.data ?? {};
      const issueId = String(data.group_id ?? data.issue_id ?? "");
      const cause = typeof data.cause === "string" ? data.cause : undefined;
      if (issueId) {
        await ctx.scheduler.runAfter(0, internal.seer.applyWebhook, {
          issueId,
          action: String(payload.action ?? "seer"),
          cause,
        });
      }
    }
    return new Response("ok", { status: 200 });
  }),
});

export default http;
