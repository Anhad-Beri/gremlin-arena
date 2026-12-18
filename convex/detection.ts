"use node";

import { v } from "convex/values";
import { gremlinById } from "../packages/shared/src/gremlins";
import { scrubString } from "../packages/shared/src/scrub";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { asRecord, issueList, sentryFetch, sentryOrg } from "./lib/sentryApi";

const ISSUE_GREMLINS = new Set(["G01", "G06", "G08", "G14"]);

export const poll = internalAction({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    initSentry();
    try {
      // SENTRY:F24-rest-api
      await Sentry.startSpan({ name: "detection.poll", op: "detection.poll", attributes: { "raid.id": args.raidId } }, async () => {
        const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
        if (!bundle || bundle.raid.status === "done" || bundle.raid.hallOfFame) return;
        for (const run of bundle.runs) {
          if (run.state === "detected" || run.state === "blind_spot") continue;
          if (run.state !== "landed" && run.state !== "attacking") continue;
          const def = gremlinById(run.gremlinId);
          const hit = await findSignal(run.gremlinId, String(args.raidId), def.detector, bundle.signals, run.fixAppliedAt);
          if (hit) {
            const ttdMs = run.landedAt ? Date.now() - run.landedAt : undefined;
            await ctx.runMutation(internal.runState.setState, {
              runId: run._id,
              state: "detected",
              detectedAt: Date.now(),
              ttdMs,
              detectedVia: hit.via,
              evidence: { ...run.evidence, ...hit.evidence },
            });
            if (ttdMs != null) {
              Sentry.metrics.distribution("detection.ttd_ms", ttdMs, {
                attributes: { gremlin_id: run.gremlinId, detected_via: hit.via },
              });
            }
            await ctx.runMutation(internal.coverage.mark, { featureId: hit.via, raidId: args.raidId });
            await ctx.runMutation(internal.detectionMutations.record, {
              raidId: args.raidId,
              gremlinId: run.gremlinId,
              summary: hit.evidence.issueTitle ?? hit.evidence.detail ?? "Sentry signal",
              sentryIssueId: hit.evidence.issueId,
              traceId: hit.evidence.traceId,
            });
            if (hit.evidence.issueId && ISSUE_GREMLINS.has(run.gremlinId)) {
              await ctx.scheduler.runAfter(0, internal.seer.trigger, {
                gremlinRunId: run._id,
                issueId: hit.evidence.issueId,
              });
            }
          } else if (run.landedAt && Date.now() - run.landedAt > def.windowMs) {
            await ctx.runMutation(internal.runState.setState, {
              runId: run._id,
              state: "blind_spot",
              fixSuggestion: suggestion(run.gremlinId),
              evidence: run.evidence,
            });
          }
        }
        const fresh = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
        const open = fresh?.runs.some((run: { state: string }) => run.state === "queued" || run.state === "attacking" || run.state === "landed");
        if (!open) await ctx.runMutation(internal.scoring.finalize, { raidId: args.raidId });
        else await ctx.scheduler.runAfter(10_000, internal.detection.poll, { raidId: args.raidId });
      });
    } finally {
      await flushSentry();
    }
  },
});

export const ingestWebhook = internalAction({
  args: { signalId: v.id("sentrySignals") },
  handler: async (ctx, args) => {
    initSentry();
    try {
      const row = await ctx.runQuery(internal.detectionMutations.getSignal, { signalId: args.signalId });
      if (!row) return;
      let raidId = row.raidId;
      let gremlinId = row.gremlinId;
      let issueId = row.sentryIssueId;
      if (issueId && (!raidId || !gremlinId)) {
        const latest = await sentryFetch(`/api/0/issues/${issueId}/events/latest/`);
        const tags = readTags(latest.body);
        raidId = raidId ?? (tags.raid_id as Id<"raids"> | undefined);
        gremlinId = gremlinId ?? tags.gremlin_id;
      }
      if (!raidId || !gremlinId) return;
      const bundle = await ctx.runQuery(internal.runState.bundle, { raidId });
      const run = bundle?.runs.find((item: { gremlinId: string; state: string; landedAt?: number; _id: Id<"gremlinRuns">; evidence?: { issueId?: string; issueTitle?: string; detail?: string } }) => item.gremlinId === gremlinId);
      if (!run || run.state === "detected") return;
      const ttdMs = run.landedAt ? Date.now() - run.landedAt : undefined;
      await ctx.runMutation(internal.runState.setState, {
        runId: run._id,
        state: "detected",
        detectedAt: Date.now(),
        ttdMs,
        detectedVia: "F23",
        evidence: {
          ...run.evidence,
          issueId,
          issueTitle: row.summary,
          detail: "Matched from a Sentry webhook",
        },
      });
      await ctx.runMutation(internal.coverage.mark, { featureId: "F23", raidId });
      if (issueId && ISSUE_GREMLINS.has(gremlinId)) {
        await ctx.scheduler.runAfter(0, internal.seer.trigger, { gremlinRunId: run._id, issueId });
      }
    } finally {
      await flushSentry();
    }
  },
});

function suggestion(id: string) {
  if (id === "G11") return "Create a metric monitor on checkout.total_mismatch > 0";
  if (id === "G07") return "Create a metric alert on shopbot.tokens per minute";
  if (id === "G02") return "Create a p95 latency alert on the pricing transaction";
  if (id === "G12") return "Upsert the inventory-sync cron monitor max runtime";
  return "Turn on the Sentry feature listed for this gremlin";
}

async function findSignal(
  gremlinId: string,
  raidId: string,
  detector: { kind: string; query: string },
  signals: Array<{ resource: string; summary: string; gremlinId?: string; sentryIssueId?: string; traceId?: string }>,
  fixAppliedAt?: number,
) {
  const org = sentryOrg();
  const tagged = `raid_id:${raidId} ${detector.query}`;
  const local = signals.find((signal) => signal.gremlinId === gremlinId || signal.summary.includes(gremlinId));
  if (gremlinId === "G11") {
    const alert = signals.find((signal) => /metric_alert|event_alert|checkout.total_mismatch/i.test(`${signal.resource} ${signal.summary}`));
    const rules = await sentryFetch(`/api/0/organizations/${org}/alert-rules/`);
    const rulesText = JSON.stringify(rules.body ?? "");
    const monitorReady = rules.ok && rulesText.includes("checkout.total_mismatch");
    if (alert || (monitorReady && fixAppliedAt)) {
      return {
        via: "F16",
        evidence: { detail: alert ? "Metric alert webhook matched" : "Monitor exists and the mismatch metric was emitted after the fix", metricValue: 1 },
      };
    }
    return null;
  }
  if (gremlinId === "G16") {
    const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?query=${encodeURIComponent(tagged)}&limit=5`);
    const issue = issueList(issues.body)[0];
    if (!issue) return null;
    const id = String(issue.id ?? "");
    const latest = await sentryFetch(`/api/0/issues/${id}/events/latest/`);
    const text = JSON.stringify(latest.body ?? "");
    const leaked = text.includes("4242 4242 4242 4242") || text.includes("4242424242424242");
    if (leaked) return null;
    return { via: "F21", evidence: { issueId: id, issueTitle: String(issue.title ?? "PII blocked"), detail: "Card and email arrived as [Filtered]" } };
  }
  if (detector.kind === "replay") {
    const replays = await sentryFetch(`/api/0/organizations/${org}/replays/?query=${encodeURIComponent(`count_rage_clicks:>0 raid_id:${raidId}`)}&per_page=5`);
    const list = issueList(replays.body);
    const replay = list[0] ?? asRecord(replays.body);
    const replayId = replay && typeof replay.id === "string" ? replay.id : undefined;
    if (replayId || local) {
      return { via: "F08", evidence: { replayId, detail: "Rage-click replay", issueTitle: "Rage click" } };
    }
    return null;
  }
  if (detector.kind === "span" || detector.kind === "profile" || detector.kind === "log" || detector.kind === "metric") {
    const dataset = detector.kind === "log" ? "logs" : detector.kind === "metric" ? "metrics" : "spans";
    const events = await sentryFetch(
      `/api/0/organizations/${org}/events/?dataset=${dataset}&query=${encodeURIComponent(tagged)}&field=id&field=trace&per_page=5&statsPeriod=1h`,
    );
    const rows = issueList(events.body);
    if (rows[0] || local) {
      const via = gremlinId === "G02" ? "F03" : gremlinId === "G05" ? "F06" : gremlinId === "G04" || gremlinId === "G07" ? "F10" : gremlinId === "G15" ? "F11" : "F24";
      return {
        via,
        evidence: {
          traceId: typeof rows[0]?.trace === "string" ? rows[0].trace : undefined,
          detail: `${detector.kind} query matched`,
          logLines: detector.kind === "log" ? ["log dataset match"] : undefined,
          metricValue: detector.kind === "metric" ? 1 : undefined,
        },
      };
    }
    return null;
  }
  if (detector.kind === "cron") {
    const monitors = await sentryFetch(`/api/0/organizations/${org}/monitors/`);
    const text = JSON.stringify(monitors.body ?? "");
    if (text.includes("timeout") || text.includes("missed") || local) {
      return { via: "F14", evidence: { detail: "Cron monitor reported a timeout or miss" } };
    }
    return null;
  }
  const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?query=${encodeURIComponent(tagged)}&limit=5`);
  const issue = issueList(issues.body)[0];
  if (!issue && !local?.sentryIssueId) return null;
  const issueId = String(issue?.id ?? local?.sentryIssueId ?? "");
  return {
    via: gremlinId === "G10" ? "F19" : gremlinId === "G18" ? "F12" : gremlinId === "G17" ? "F20" : "F01",
    evidence: {
      issueId,
      issueTitle: String(issue?.title ?? local?.summary ?? "Sentry issue"),
      issueUrl: issueId ? `https://${org}.sentry.io/issues/${issueId}/` : undefined,
      detail: scrubString(String(issue?.culprit ?? "issue search")),
    },
  };
}

function readTags(body: unknown): { raid_id?: Id<"raids">; gremlin_id?: string } {
  const record = asRecord(body);
  const tags = record?.tags;
  const out: { raid_id?: Id<"raids">; gremlin_id?: string } = {};
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      const row = asRecord(tag);
      if (!row) continue;
      if (row.key === "raid_id" && typeof row.value === "string") out.raid_id = row.value as Id<"raids">;
      if (row.key === "gremlin_id" && typeof row.value === "string") out.gremlin_id = row.value;
    }
  }
  return out;
}
