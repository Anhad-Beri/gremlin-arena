import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { projectIdFromDsn, tunnelEnvelopeUrl } from "../packages/shared/src/tunnel";
import { hmacSha256Hex, safeEqual } from "../packages/shared/src/hmac";
import { scrubString } from "../packages/shared/src/scrub";
import { causeText } from "../packages/shared/src/seer";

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
    const data = payload.data ?? {};
    const issue = data.issue as { id?: string; title?: string } | undefined;
    // Error webhooks carry the event's own tags, so a raid signal can be matched without asking Sentry again.
    const event = data.error as { title?: string; message?: string; issue_id?: string | number; tags?: unknown; contexts?: { trace?: { trace_id?: string }; flags?: { values?: Array<{ flag?: string; result?: unknown }> } } } | undefined;
    const tags = new Map(Array.isArray(event?.tags) ? event.tags.filter((tag): tag is [string, string] => Array.isArray(tag) && tag.length === 2) : []);
    const issueId = issue?.id ?? event?.issue_id ?? data.group_id;
    const signalId = await ctx.runMutation(internal.detectionMutations.record, {
      source: "webhook",
      resource,
      summary: scrubString(String(issue?.title ?? event?.title ?? event?.message ?? payload.action ?? resource)).slice(0, 300),
      sentryIssueId: issueId ? String(issueId) : undefined,
      traceId: event?.contexts?.trace?.trace_id,
      requestId,
      raw: scrubString(raw).slice(0, 2000),
      raidTag: tags.get("raid_id"),
      gremlinId: tags.get("gremlin_id") ?? "unmatched",
    });
    // Flag Flipper is about the flag, so its error only counts when the event names it.
    const flagged = event?.contexts?.flags?.values?.some((item) => item.flag === "new-checkout" && item.result === true);
    if (resource === "error" && (tags.get("gremlin_id") !== "G14" || flagged)) await ctx.scheduler.runAfter(0, internal.detection.ingestWebhook, { signalId });
    if (resource === "seer" && issueId) {
      const cause = causeText(data.root_cause);
      await ctx.runMutation(internal.seerState.fromWebhook, { issueId: String(issueId), action: String(payload.action ?? "seer"), cause });
    }
    return new Response("ok", { status: 200 });
  }),
});

async function sha256(value: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Agents sign in with the agent secret, never with the secret that opens the workspace in the browser.
async function findAgent(ctx: ActionCtx, secret: string) {
  const demo = process.env.GREMLIN_AGENT_SECRET;
  if (demo && safeEqual(await sha256(secret), await sha256(demo))) return { workspaceId: undefined, killed: false };
  const workspace = await ctx.runQuery(internal.workspaces.byAgentHash, { agentSecretHash: await sha256(secret) });
  return workspace ? { workspaceId: workspace._id, killed: Boolean(workspace.killed) } : null;
}

http.route({
  path: "/agent/poll",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // SENTRY:F33-agent-telemetry
    const body = (await request.json().catch(() => ({}))) as { secret?: string };
    if (!body.secret) return new Response("missing secret", { status: 401 });
    const agent = await findAgent(ctx, body.secret);
    if (!agent) return new Response("unknown workspace", { status: 401 });
    const commands = await ctx.runMutation(internal.workspaces.claim, { workspaceId: agent.workspaceId });
    return Response.json({ commands, killed: agent.killed });
  }),
});

http.route({
  path: "/agent/result",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = (await request.json().catch(() => ({}))) as { secret?: string; commandId?: string; ok?: boolean; detail?: string };
    if (!body.secret || !body.commandId) return new Response("missing fields", { status: 400 });
    if (!(await findAgent(ctx, body.secret))) return new Response("unknown workspace", { status: 401 });
    await ctx.runMutation(internal.workspaces.finish, {
      commandId: body.commandId as never,
      ok: Boolean(body.ok),
      detail: body.detail ?? "",
    });
    return Response.json({ ok: true });
  }),
});

export default http;
