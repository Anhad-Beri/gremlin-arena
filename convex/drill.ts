"use node";

import { NodeClient, defaultStackParser, makeNodeTransport } from "@sentry/node";
import { v } from "convex/values";
import { parseDsn } from "../packages/shared/src/tunnel";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { decryptSecret } from "./lib/crypto";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";

const READ_BACK_MS = 90_000;

type Step = { name: string; result: "Pass" | "Fail" | "Skipped"; detail: string; url?: string };

async function sentryGet(host: string, token: string, path: string) {
  const res = await fetch(`https://${host}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { ok: res.ok, status: res.status, body, text };
}

const hex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

// Logs and metrics use Sentry's batched item envelopes.
async function sendItems(dsn: string, type: "log" | "trace_metric", item: Record<string, unknown>) {
  const parsed = parseDsn(dsn);
  if (!parsed) return { ok: false, status: 0 };
  const contentType = type === "log" ? "application/vnd.sentry.items.log+json" : "application/vnd.sentry.items.trace-metric+json";
  const envelope = `${JSON.stringify({ dsn, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type, item_count: 1, content_type: contentType })}\n${JSON.stringify({ items: [item] })}\n`;
  const url = `https://${parsed.host}/api/${parsed.projectId}/envelope/?sentry_key=${parsed.publicKey}`;
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-sentry-envelope" }, body: envelope });
  return { ok: res.ok, status: res.status };
}

async function sendEnvelope(dsn: string, itemType: string, payload: Record<string, unknown>) {
  const parsed = parseDsn(dsn);
  if (!parsed) return { ok: false, status: 0 };
  const eventId = String(payload.event_id ?? crypto.randomUUID().replace(/-/g, ""));
  const envelope = `${JSON.stringify({ event_id: eventId, dsn })}\n${JSON.stringify({ type: itemType })}\n${JSON.stringify({ ...payload, event_id: eventId })}\n`;
  const url = `https://${parsed.host}/api/${parsed.projectId}/envelope/?sentry_key=${parsed.publicKey}`;
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-sentry-envelope" }, body: envelope });
  return { ok: res.ok, status: res.status, eventId };
}

export const run = action({
  args: { secret: v.string(), demo: v.optional(v.boolean()), consent: v.boolean() },
  handler: async (ctx, args) => {
    if (!args.consent) throw new Error("Confirm the drill consent checkbox first");
    initSentry();
    const drillId = `drill-${Date.now().toString(36)}`;
    try {
      return await Sentry.startSpan({ name: "drill.run", op: "drill", attributes: { "drill.id": drillId } }, async () => {
        const started = Date.now();
        // SENTRY:F32-drill-client
        const workspace = await ctx.runQuery(internal.workspaces.internalGet, { secret: args.secret });
        const host = args.demo ? "sentry.io" : workspace.region || "sentry.io";
        const org = args.demo ? process.env.SENTRY_ORG || "anhad-beri" : workspace.orgSlug;
        const token = args.demo ? process.env.SENTRY_AUTH_TOKEN : workspace.tokenCipher ? await decryptSecret(workspace.tokenCipher) : undefined;
        const writeToken = args.demo ? process.env.SENTRY_AUTH_TOKEN : workspace.writeTokenCipher ? await decryptSecret(workspace.writeTokenCipher) : undefined;
        const dsn = args.demo ? process.env.SENTRY_DSN_WORKER || process.env.SENTRY_DSN : workspace.dsnCipher ? await decryptSecret(workspace.dsnCipher) : undefined;
        if (!org || !token || !dsn) throw new Error("Drill needs an org, a token, and a project DSN");
        const client = new NodeClient({
          dsn,
          transport: makeNodeTransport,
          stackParser: defaultStackParser,
          environment: "gremlin-drill",
          integrations: [],
        });
        client.init();
        const steps: Step[] = [];
        const issueUrl = (id: string) => `https://${org}.sentry.io/issues/${id}/`;

        const errorId = client.captureException(new Error("Gremlin drill error"), {
          captureContext: { tags: { gremlin_drill: "true", drill_id: drillId }, fingerprint: ["gremlin-drill", drillId] },
        });
        await client.flush(5000);

        const traceId = hex(16);
        const now = Date.now() / 1000;
        const attributes = {
          drill_id: { type: "string", value: drillId },
          gremlin_drill: { type: "string", value: "true" },
          "sentry.environment": { type: "string", value: "gremlin-drill" },
        };
        await sendEnvelope(dsn, "transaction", {
          event_id: hex(16),
          type: "transaction",
          transaction: "gremlin drill slow span",
          transaction_info: { source: "custom" },
          platform: "node",
          environment: "gremlin-drill",
          start_timestamp: now - 3.2,
          timestamp: now,
          tags: { drill_id: drillId, gremlin_drill: "true" },
          contexts: { trace: { trace_id: traceId, span_id: hex(8), op: "http.client", status: "ok", data: { drill_id: drillId } } },
          spans: [],
        });
        await sendItems(dsn, "log", { timestamp: now, trace_id: traceId, level: "error", severity_number: 17, body: `gremlin drill log ${drillId}`, attributes });
        await sendItems(dsn, "trace_metric", { timestamp: now, trace_id: traceId, name: "gremlin.drill", value: 1, type: "counter", attributes });
        await sendEnvelope(dsn, "feedback", {
          event_id: crypto.randomUUID().replace(/-/g, ""),
          timestamp: new Date().toISOString(),
          platform: "javascript",
          level: "info",
          contexts: { feedback: { message: `Gremlin drill feedback ${drillId}`, contact_email: "drill@example.com" } },
          tags: { drill_id: drillId },
        });
        const piiId = client.captureException(new Error("Gremlin drill pii"), {
          captureContext: {
            tags: { drill_id: drillId, gremlin_drill: "true" },
            extra: { card: "4242 4242 4242 4242", email: "drill-user@example.com" },
            fingerprint: ["gremlin-drill-pii", drillId],
          },
        });
        await client.flush(5000);
        await client.close(2000);

        // Sentry indexes each signal at its own pace, so poll until each one reads back or the deadline passes.
        const eventsPath = (dataset: string, fields: string[]) =>
          `/api/0/organizations/${org}/events/?dataset=${dataset}&statsPeriod=1h&per_page=1${fields.map((field) => `&field=${encodeURIComponent(field)}`).join("")}&query=${encodeURIComponent(`drill_id:${drillId}`)}`;
        const sentAt = Date.now();
        const after = () => `${Math.round((Date.now() - sentAt) / 1000)}s`;
        const rowsOf = (body: unknown) => (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data) ? (body as { data: unknown[] }).data : []);
        type Issue = { id?: string; title?: string };
        const waitFor = async <T,>(path: string, pick: (body: unknown) => T | undefined) => {
          let status = 0;
          while (Date.now() - sentAt < READ_BACK_MS) {
            const res = await sentryGet(host, token, path);
            status = res.status;
            const value = res.ok ? pick(res.body) : undefined;
            if (value !== undefined) return { value, status, took: after() };
            if (status === 401 || status === 403) break;
            await new Promise((resolve) => setTimeout(resolve, 3000));
          }
          return { value: undefined, status, took: after() };
        };
        const issuePath = (search: string) => `/api/0/organizations/${org}/issues/?query=${encodeURIComponent(search)}&limit=10`;
        const issueTitled = (title: string) => (body: unknown) => (Array.isArray(body) ? (body as Issue[]) : []).find((row) => String(row.title ?? "").includes(title));
        const firstRow = (body: unknown) => rowsOf(body)[0] as Record<string, unknown> | undefined;
        const [errorHit, spanHit, logHit, metricHit, piiHit, feedbackHit] = await Promise.all([
          waitFor(issuePath(`drill_id:${drillId}`), issueTitled("Gremlin drill error")),
          waitFor(eventsPath("spans", ["id", "trace"]), firstRow),
          waitFor(eventsPath("logs", ["id", "message"]), firstRow),
          waitFor(eventsPath("tracemetrics", ["id", "metric.name"]), firstRow),
          waitFor(issuePath(`drill_id:${drillId}`), issueTitled("Gremlin drill pii")),
          waitFor(issuePath(`issue.category:feedback ${drillId}`), issueTitled(drillId)),
        ]);
        const missed = (hit: { status: number; took: string }) => `Sent, but not readable after ${hit.took}. Last search HTTP ${hit.status}.`;
        const errorIssue = errorHit.value;
        steps.push(errorIssue?.id
          ? { name: "Error event", result: "Pass", detail: `Became an issue in ${errorHit.took}. Event ${errorId}.`, url: issueUrl(String(errorIssue.id)) }
          : { name: "Error event", result: "Fail", detail: missed(errorHit) });
        steps.push(spanHit.value
          ? { name: "Slow span", result: "Pass", detail: `The 3.2s span was read back in ${spanHit.took}.`, url: `https://${org}.sentry.io/explore/traces/trace/${traceId}/` }
          : { name: "Slow span", result: "Fail", detail: missed(spanHit) });
        steps.push(logHit.value
          ? { name: "Log", result: "Pass", detail: `The error log was read back in ${logHit.took}.` }
          : { name: "Log", result: "Fail", detail: missed(logHit) });
        steps.push(metricHit.value
          ? { name: "Metric", result: "Pass", detail: `The gremlin.drill counter was read back in ${metricHit.took}.` }
          : { name: "Metric", result: "Fail", detail: missed(metricHit) });

        if (!writeToken) {
          steps.push({ name: "Cron check-in", result: "Skipped", detail: "Skipped: needs write token." });
        } else {
          const slug = `gremlin-${drillId}`;
          const projectId = parseDsn(dsn)?.projectId;
          const projects = await sentryGet(host, token, `/api/0/organizations/${org}/projects/`);
          const project = (Array.isArray(projects.body) ? projects.body as Array<{ id?: string; slug?: string }> : []).find((row) => String(row.id) === projectId)?.slug;
          const headers = { Authorization: `Bearer ${writeToken}`, "Content-Type": "application/json" };
          const created = await fetch(`https://${host}/api/0/organizations/${org}/monitors/`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              name: slug,
              slug,
              project,
              type: "cron_job",
              config: { schedule_type: "crontab", schedule: "0 0 1 1 *", checkin_margin: 1, max_runtime: 1, timezone: "UTC" },
            }),
          });
          if (!created.ok) {
            steps.push({ name: "Cron check-in", result: "Fail", detail: `Monitor create HTTP ${created.status}: ${(await created.text()).slice(0, 160)}` });
          } else {
            try {
              await sendEnvelope(dsn, "check_in", { check_in_id: hex(16), monitor_slug: slug, status: "error", environment: "gremlin-drill" });
              const cronHit = await waitFor(`/api/0/organizations/${org}/monitors/${slug}/checkins/?per_page=1`, (body) => (Array.isArray(body) ? body[0] as { status?: string } | undefined : undefined));
              steps.push(cronHit.value
                ? { name: "Cron check-in", result: "Pass", detail: `A temporary monitor recorded a "${cronHit.value.status}" check-in, then was removed.` }
                : { name: "Cron check-in", result: "Fail", detail: missed(cronHit) });
            } finally {
              // Only ever removes the temporary monitor this drill created.
              await fetch(`https://${host}/api/0/organizations/${org}/monitors/${slug}/`, { method: "DELETE", headers });
            }
          }
        }

        const piiIssue = piiHit.value;
        if (!piiIssue?.id) {
          steps.push({ name: "PII leak", result: "Fail", detail: `PII event ${piiId}: ${missed(piiHit)} Scrubbing was not verified.` });
        } else {
          const latest = await sentryGet(host, token, `/api/0/organizations/${org}/issues/${piiIssue.id}/events/latest/`);
          const leaks = [/4242 ?4242 ?4242 ?4242/.test(latest.text) ? "card number" : "", latest.text.includes("drill-user@example.com") ? "email address" : ""].filter(Boolean);
          steps.push(!latest.ok
            ? { name: "PII leak", result: "Fail", detail: `Could not read the stored event. HTTP ${latest.status}.`, url: issueUrl(String(piiIssue.id)) }
            : leaks.length
              ? { name: "PII leak", result: "Fail", detail: `The stored event still contains the test ${leaks.join(" and ")}. Add it to Sentry's sensitive fields. If you just did, wait a few minutes and drill again.`, url: issueUrl(String(piiIssue.id)) }
              : { name: "PII leak", result: "Pass", detail: "The test card and email were both scrubbed from the stored event.", url: issueUrl(String(piiIssue.id)) });
        }

        steps.push(feedbackHit.value
          ? { name: "Feedback", result: "Pass", detail: `The feedback reached the inbox in ${feedbackHit.took}.`, url: feedbackHit.value.id ? issueUrl(String(feedbackHit.value.id)) : undefined }
          : { name: "Feedback", result: "Fail", detail: missed(feedbackHit) });

        if (errorIssue?.id) {
          const seer = await fetch(`https://${host}/api/0/organizations/${org}/issues/${errorIssue.id}/autofix/`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ step: "root_cause", stopping_point: "root_cause" }),
          });
          steps.push(seer.status === 202 || seer.ok
            ? { name: "Seer", result: "Pass", detail: `Seer accepted root-cause analysis for issue ${errorIssue.id}.`, url: issueUrl(String(errorIssue.id)) }
            : { name: "Seer", result: "Fail", detail: seer.status === 409 ? "Seer needs the GitHub integration installed in this org before it can run." : `Seer HTTP ${seer.status}.` });
        } else {
          steps.push({ name: "Seer", result: "Skipped", detail: "Skipped: no drill issue id came back, so Seer was not started." });
        }

        const passed = steps.filter((step) => step.result === "Pass").length;
        const scored = steps.filter((step) => step.result !== "Skipped").length;
        const score = scored ? Math.round((100 * passed) / scored) : 0;
        const report = JSON.stringify({ drillId, steps, score });
        await ctx.runMutation(internal.workspaces.saveDrill, {
          workspaceId: workspace._id,
          score,
          report,
          drillId,
          demo: Boolean(args.demo),
        });
        Sentry.metrics.distribution("drill.ttd_ms", Date.now() - started, { attributes: { "drill.id": drillId } });
        Sentry.metrics.count("drill.blind_spots", steps.filter((step) => step.result === "Fail").length, { attributes: { "drill.id": drillId } });
        return { drillId, score, report };
      });
    } finally {
      await flushSentry();
    }
  },
});
