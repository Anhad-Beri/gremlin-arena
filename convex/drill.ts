"use node";

import { NodeClient, defaultStackParser, makeNodeTransport } from "@sentry/node";
import { v } from "convex/values";
import { parseDsn } from "../packages/shared/src/tunnel";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { decryptSecret } from "./lib/crypto";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";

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
        client.captureMessage("gremlin drill log", "error");
        await client.flush(5000);

        const spanId = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
        const traceId = crypto.randomUUID().replace(/-/g, "");
        const now = Date.now() / 1000;
        await sendEnvelope(dsn, "span", {
          event_id: crypto.randomUUID().replace(/-/g, ""),
          span_id: spanId,
          trace_id: traceId,
          start_timestamp: now - 3.2,
          timestamp: now,
          description: "gremlin drill slow span",
          op: "http.client",
          status: "ok",
          tags: { drill_id: drillId, gremlin_drill: "true" },
          data: { drill_id: drillId },
        });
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

        await new Promise((resolve) => setTimeout(resolve, 4000));

        const issues = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?query=${encodeURIComponent(`drill_id:${drillId}`)}&limit=10`);
        const issueRows = Array.isArray(issues.body) ? issues.body as Array<{ id?: string; title?: string }> : [];
        const errorIssue = issueRows.find((row) => String(row.title ?? "").includes("Gremlin drill error"));
        steps.push(errorIssue?.id
          ? { name: "Error event", result: "Pass", detail: `Issue ${errorIssue.id} contains drill ${drillId}. Event ${errorId}.`, url: issueUrl(String(errorIssue.id)) }
          : { name: "Error event", result: "Fail", detail: `No issue with drill_id ${drillId} yet. Search HTTP ${issues.status}.` });

        const spans = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=spans&statsPeriod=1h&per_page=5&field=id&field=span.description&query=${encodeURIComponent(`drill_id:${drillId}`)}`);
        const spanFound = spans.text.includes(drillId) || spans.text.includes("gremlin drill slow span");
        steps.push(spanFound
          ? { name: "Slow span", result: "Pass", detail: "A 3.2s span tagged with this drill id was read back.", url: `https://${org}.sentry.io/explore/traces/` }
          : { name: "Slow span", result: "Fail", detail: `Span read-back did not find drill ${drillId}. HTTP ${spans.status}.` });

        const logs = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=logs&statsPeriod=1h&per_page=5&field=message&query=${encodeURIComponent(`drill_id:${drillId}`)}`);
        steps.push(logs.ok && (logs.text.includes(drillId) || logs.text.includes("gremlin drill log"))
          ? { name: "Log", result: "Pass", detail: "The error log was read back from the logs dataset." }
          : { name: "Log", result: "Fail", detail: `Log read-back missed drill ${drillId}. HTTP ${logs.status}.` });

        const metrics = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=metrics&statsPeriod=1h&per_page=1&field=id`);
        steps.push({
          name: "Metric",
          result: "Skipped",
          detail: metrics.ok
            ? "The drill client cannot emit a trace metric through the envelope helper yet. No metric was claimed as sent."
            : `Metrics dataset HTTP ${metrics.status}. No metric pass was recorded.`,
        });

        if (!writeToken) {
          steps.push({ name: "Cron check-in", result: "Skipped", detail: "Skipped: needs write token." });
        } else {
          const created = await fetch(`https://${host}/api/0/organizations/${org}/monitors/`, {
            method: "POST",
            headers: { Authorization: `Bearer ${writeToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              name: `gremlin-drill-${drillId}`,
              slug: `gremlin-drill-${drillId}`,
              type: "cron_job",
              config: { schedule: { type: "crontab", value: "0 0 1 1 *" }, checkin_margin: 1, max_runtime: 1, timezone: "UTC" },
            }),
          });
          const createdText = await created.text();
          steps.push(created.ok
            ? { name: "Cron check-in", result: "Pass", detail: `Temporary monitor gremlin-drill-${drillId} was created.`, url: `https://${org}.sentry.io/crons/` }
            : { name: "Cron check-in", result: "Fail", detail: `Monitor create HTTP ${created.status}: ${createdText.slice(0, 160)}` });
        }

        const piiIssue = issueRows.find((row) => String(row.title ?? "").includes("Gremlin drill pii"));
        if (!piiIssue?.id) {
          steps.push({ name: "PII leak", result: "Fail", detail: `PII event ${piiId} was not found as an issue, so scrubbing was not verified.` });
        } else {
          const latest = await sentryGet(host, token, `/api/0/organizations/${org}/issues/${piiIssue.id}/events/latest/`);
          const leaked = latest.text.includes("4242 4242 4242 4242") || latest.text.includes("4242424242424242");
          const filtered = latest.text.includes("[Filtered]") || latest.text.includes("Filtered");
          steps.push(!leaked && filtered
            ? { name: "PII leak", result: "Pass", detail: "Stored event has [Filtered] and no raw card number.", url: issueUrl(String(piiIssue.id)) }
            : { name: "PII leak", result: "Fail", detail: leaked ? "Stored event still contains the test card number." : "Stored event did not show [Filtered].", url: issueUrl(String(piiIssue.id)) });
        }

        const feedback = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?query=${encodeURIComponent(drillId)}&limit=10`);
        const feedbackHit = feedback.text.includes("Gremlin drill feedback") || feedback.text.includes(drillId) && feedback.text.toLowerCase().includes("feedback");
        steps.push(feedbackHit
          ? { name: "Feedback", result: "Pass", detail: "A feedback event for this drill id was found." }
          : { name: "Feedback", result: "Fail", detail: `Feedback read-back did not find drill ${drillId}. HTTP ${feedback.status}.` });

        if (errorIssue?.id) {
          const seer = await fetch(`https://${host}/api/0/organizations/${org}/issues/${errorIssue.id}/autofix/`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ step: "root_cause", stopping_point: "root_cause" }),
          });
          steps.push(seer.status === 202 || seer.ok
            ? { name: "Seer", result: "Pass", detail: `Seer accepted root-cause analysis for issue ${errorIssue.id}.`, url: issueUrl(String(errorIssue.id)) }
            : { name: "Seer", result: "Fail", detail: `Seer HTTP ${seer.status}.` });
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
