import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { projectIdFromDsn, tunnelEnvelopeUrl } from "../packages/shared/src/tunnel";
import { hmacSha256Hex, safeEqual } from "../packages/shared/src/hmac";
import { scrubString } from "../packages/shared/src/scrub";

const http = httpRouter();

const BROWSER_ORIGINS = new Set([
  "https://gremlin-arena.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function corsHeaders(request: Request) {
  const origin = request.headers.get("Origin") ?? "";
  const allow = BROWSER_ORIGINS.has(origin) ? origin : "https://gremlin-arena.vercel.app";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function withCors(request: Request, response: Response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request))) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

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
  method: "OPTIONS",
  handler: httpAction(async (_ctx, request) => new Response(null, { status: 204, headers: corsHeaders(request) })),
});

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
      return withCors(request, new Response("bad envelope", { status: 400 }));
    }
    const target = tunnelEnvelopeUrl(dsn, allowedProjects());
    if (!target) return withCors(request, new Response("dsn not allowed", { status: 403 }));
    const upstream = await fetch(target, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body,
    });
    return withCors(request, new Response(await upstream.text(), { status: upstream.status }));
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

async function sha256(value: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

http.route({
  path: "/agent/poll",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // SENTRY:F33-agent-telemetry
    const body = (await request.json().catch(() => ({}))) as { secret?: string };
    if (!body.secret) return new Response("missing secret", { status: 401 });
    const workspace = await ctx.runQuery(internal.workspaces.byHash, { secretHash: await sha256(body.secret) });
    if (!workspace) return new Response("unknown workspace", { status: 401 });
    const commands = await ctx.runMutation(internal.workspaces.claim, { workspaceId: workspace._id });
    return Response.json({ commands, killed: Boolean(workspace.killed) });
  }),
});

http.route({
  path: "/agent/result",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = (await request.json().catch(() => ({}))) as { secret?: string; commandId?: string; ok?: boolean; detail?: string };
    if (!body.secret || !body.commandId) return new Response("missing fields", { status: 400 });
    const workspace = await ctx.runQuery(internal.workspaces.byHash, { secretHash: await sha256(body.secret) });
    if (!workspace) return new Response("unknown workspace", { status: 401 });
    await ctx.runMutation(internal.workspaces.finish, {
      commandId: body.commandId as never,
      ok: Boolean(body.ok),
      detail: body.detail ?? "",
    });
    return Response.json({ ok: true });
  }),
});

export default http;
