"use node";

import { v } from "convex/values";
import { GREMLINS } from "../packages/shared/src/gremlins";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { decryptSecret } from "./lib/crypto";

type Grade = "Covered" | "Partial" | "Blind";

async function sentryGet(host: string, token: string, path: string) {
  const res = await fetch(`https://${host}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { ok: res.ok, status: res.status, body };
}

function countOf(body: unknown) {
  if (Array.isArray(body)) return body.length;
  if (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)) return (body as { data: unknown[] }).data.length;
  return 0;
}

export const run = action({
  args: { secret: v.string(), demo: v.optional(v.boolean()) },
  handler: async (ctx, args): Promise<{ score: number; shareToken: string; report: string }> => {
    initSentry();
    try {
      return await Sentry.startSpan({ name: "audit.run", op: "audit", attributes: { "audit.demo": Boolean(args.demo) } }, async () => {
        const started = Date.now();
        // SENTRY:F31-setup-audit
        const workspace = await ctx.runQuery(internal.workspaces.internalGet, { secret: args.secret });
        const host = args.demo ? "sentry.io" : workspace.region || "sentry.io";
        const org = args.demo ? process.env.SENTRY_ORG || "anhad-beri" : workspace.orgSlug;
        const token = args.demo ? process.env.SENTRY_AUTH_TOKEN : workspace.tokenCipher ? await decryptSecret(workspace.tokenCipher) : undefined;
        if (!org || !token) throw new Error(args.demo ? "Demo org token is not configured" : "Add an org slug and a read token first");
        const projects = await sentryGet(host, token, `/api/0/organizations/${org}/projects/`);
        const issues = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?statsPeriod=7d&limit=5`);
        const replays = await sentryGet(host, token, `/api/0/organizations/${org}/replays/?statsPeriod=7d&per_page=5`);
        const monitors = await sentryGet(host, token, `/api/0/organizations/${org}/monitors/`);
        const alerts = await sentryGet(host, token, `/api/0/organizations/${org}/alert-rules/`);
        const spans = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=spans&statsPeriod=7d&per_page=1&field=id`);
        const logs = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=logs&statsPeriod=7d&per_page=1&field=id`);
        const alertText = JSON.stringify(alerts.body ?? "");
        const signals = {
          issues: issues.ok && countOf(issues.body) > 0,
          spans: spans.ok && countOf(spans.body) > 0,
          replays: replays.ok && countOf(replays.body) > 0,
          logs: logs.ok && countOf(logs.body) > 0,
          monitors: monitors.ok && countOf(monitors.body) > 0,
          alerts: alerts.ok && countOf(alerts.body) > 0,
          projects: projects.ok ? countOf(projects.body) : 0,
        };
        const rows = GREMLINS.map((gremlin) => {
          let grade: Grade = "Blind";
          let why = "No matching telemetry showed up in the last 7 days.";
          if (gremlin.detector.kind === "issue" && signals.issues) {
            grade = "Covered";
            why = "Issues are arriving.";
          } else if ((gremlin.detector.kind === "span" || gremlin.detector.kind === "profile") && signals.spans) {
            grade = gremlin.id === "G02" && !alertText.includes("p95") ? "Partial" : "Covered";
            why = grade === "Partial" ? "Spans arrive, but no latency monitor was found." : "Spans are arriving.";
          } else if (gremlin.detector.kind === "replay" && signals.replays) {
            grade = "Covered";
            why = "Session replays are arriving.";
          } else if (gremlin.detector.kind === "log" && signals.logs) {
            grade = "Covered";
            why = "Logs are searchable.";
          } else if (gremlin.detector.kind === "cron" && signals.monitors) {
            grade = "Covered";
            why = "Cron monitors exist.";
          } else if (gremlin.id === "G11") {
            grade = alertText.includes("checkout.total_mismatch") ? "Covered" : "Blind";
            why = grade === "Blind" ? "A silent metric needs a monitor or it never pages anyone." : "A mismatch monitor exists.";
          } else if (gremlin.detector.kind === "metric" && signals.spans) {
            grade = "Partial";
            why = "Tracing is on. A custom metric monitor was not confirmed.";
          }
          return { id: gremlin.id, name: gremlin.name, grade, why, fix: gremlin.signal };
        });
        const covered = rows.filter((row) => row.grade === "Covered").length;
        const partial = rows.filter((row) => row.grade === "Partial").length;
        const score = Math.round((100 * (covered + partial * 0.5)) / rows.length);
        const report = JSON.stringify({ org, host, signals, rows, score, checkedAt: Date.now() });
        const saved = await ctx.runMutation(internal.workspaces.saveAudit, {
          workspaceId: workspace._id,
          score,
          report,
          demo: Boolean(args.demo),
        });
        Sentry.metrics.distribution("audit.duration_ms", Date.now() - started, { attributes: { demo: String(Boolean(args.demo)) } });
        return { score, shareToken: saved.shareToken, report };
      });
    } finally {
      await flushSentry();
    }
  },
});
