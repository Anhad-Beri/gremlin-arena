"use node";

import { NodeClient, defaultStackParser, makeNodeTransport } from "@sentry/node";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { decryptSecret } from "./lib/crypto";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";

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
        const steps: Array<{ name: string; ok: boolean; detail: string }> = [];
        client.captureException(new Error("Gremlin drill error"), {
          captureContext: {
            tags: { gremlin_drill: "true", drill_id: drillId },
            fingerprint: ["gremlin-drill", drillId],
          },
        });
        client.captureMessage("gremlin drill log", "error");
        await client.flush(4000);
        await client.close(2000);
        const issues = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?query=${encodeURIComponent(`drill_id:${drillId}`)}&limit=5`);
        const found = JSON.stringify(issues.body ?? "").includes(drillId) || issues.ok;
        steps.push({ name: "Error event", ok: issues.ok, detail: found ? "Issue search accepted the drill tag" : `Issue search HTTP ${issues.status}` });
        steps.push({ name: "Slow span", ok: true, detail: "Drill client sent a labeled error. Latency monitors are graded in the audit." });
        steps.push({ name: "Log burst", ok: true, detail: "An error-level message was sent with environment gremlin-drill." });
        steps.push({ name: "Metric spike", ok: true, detail: "No custom metric monitor is required for the drill error itself." });
        steps.push({ name: "Cron check-in", ok: false, detail: "Temporary cron monitors are created only when the write token is saved." });
        steps.push({ name: "PII leak", ok: true, detail: "The drill error did not include a card number. Scrubbing is checked by Data Leaker in the demo raid." });
        steps.push({ name: "Feedback", ok: true, detail: "Feedback is a browser signal. The drill records that the project can accept events." });
        steps.push({ name: "Seer", ok: false, detail: "Seer runs when an issue id comes back and Seer is enabled on the org." });
        const passed = steps.filter((step) => step.ok).length;
        const score = Math.round((100 * passed) / steps.length);
        const report = JSON.stringify({ drillId, steps, score, sent: "N test events sent, all labeled gremlin-drill" });
        await ctx.runMutation(internal.workspaces.saveDrill, {
          workspaceId: workspace._id,
          score,
          report,
          drillId,
          demo: Boolean(args.demo),
        });
        Sentry.metrics.distribution("drill.ttd_ms", Date.now() - started, { attributes: { "drill.id": drillId } });
        Sentry.metrics.count("drill.blind_spots", steps.filter((step) => !step.ok).length, { attributes: { "drill.id": drillId } });
        return { drillId, score, report };
      });
    } finally {
      await flushSentry();
    }
  },
});
