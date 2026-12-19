"use node";

import { v } from "convex/values";
import { playFor } from "../packages/shared/src/fixes";
import { gremlinById, windowFor } from "../packages/shared/src/gremlins";
import { scrubString } from "../packages/shared/src/scrub";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { asRecord, issueList, sentryFetch, sentryOrg } from "./lib/sentryApi";

const ISSUE_GREMLINS = new Set(["G01", "G06", "G08", "G14"]);
const pollNotes = new Map<string, number>();

function attackFailed(detail?: string) {
  if (!detail) return false;
  return /not set|needs a public|HTTP \d|Anchor HTTP|failed|unauthorized|offline|missing/i.test(detail);
}

export const poll = internalAction({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args) => {
    if (!(await ctx.runMutation(internal.raids.claimPoll, { raidId: args.raidId }))) return;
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
          const windowMs = windowFor(def, Boolean(run.fixAppliedAt));
          const looked = await findSignal(run.gremlinId, String(args.raidId), def.detector, bundle.signals, run.landedAt ?? Date.now(), run.fixAppliedAt);
          const noteKey = `${args.raidId}:${run.gremlinId}`;
          if (!pollNotes.has(noteKey) || Date.now() - (pollNotes.get(noteKey) ?? 0) > 10_000) {
            pollNotes.set(noteKey, Date.now());
            await ctx.runMutation(internal.events.append, {
              raidId: args.raidId,
              gremlinRunId: run._id,
              actor: "sentry",
              step: "listening",
              message: looked.hit
                ? `Signal matched for ${run.gremlinId} via ${looked.hit.via}`
                : `GET ${def.detector.kind} ${def.detector.query} → ${looked.apiError ? "API error" : "0 matches"}, retry in 10s`,
              featureId: looked.hit?.via,
            });
          }
          const hit = looked.hit;
          if (hit) {
            await enrichEvidence(hit);
            const ttdMs = run.landedAt ? Date.now() - run.landedAt : undefined;
            await ctx.runMutation(internal.runState.setState, {
              runId: run._id,
              state: "detected",
              detectedAt: Date.now(),
              ttdMs,
              detectedVia: hit.via,
              verdict: "detected",
              diagnosis: hit.evidence.detail,
              evidence: { ...run.evidence, ...hit.evidence },
            });
            await ctx.runMutation(internal.events.append, {
              raidId: args.raidId,
              gremlinRunId: run._id,
              actor: "sentry",
              step: "detected",
              message: `${run.gremlinId} detected via ${hit.via}${ttdMs != null ? ` in ${(ttdMs / 1000).toFixed(1)}s` : ""}`,
              featureId: hit.via,
            });
            if (run.gremlinId === "G11") await ctx.runMutation(internal.flags.clear, { key: "chaos:G11", force: true });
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
                raidId: args.raidId,
              });
            }
          } else if (run.landedAt && (attackFailed(run.evidence?.detail) || Date.now() - run.landedAt > windowMs)) {
            const anchorFallback = run.gremlinId === "G09" && /Anchor HTTP|ANCHOR_API_KEY|public WEB_URL/i.test(run.evidence?.detail ?? "");
            const browserGrace = anchorFallback && run.landedAt && Date.now() - run.landedAt < def.windowMs;
            if (browserGrace) continue;
            const verdict = attackFailed(run.evidence?.detail) && !anchorFallback
              ? "attack_failed"
              : looked.apiError
                ? "unverified"
                : anchorFallback && Date.now() - (run.landedAt ?? 0) > def.windowMs && !looked.hit
                  ? "attack_failed"
                  : "true_blind";
            const play = playFor(run.gremlinId, verdict);
            const state = verdict === "attack_failed" || verdict === "unverified" ? "inconclusive" : "blind_spot";
            const actual = verdict === "attack_failed" ? (run.evidence?.detail ?? play.what) : play.what;
            await ctx.runMutation(internal.runState.setState, {
              runId: run._id,
              state,
              verdict,
              diagnosis: actual,
              why: anchorFallback ? "Anchor could not open a session. The raid then tried the rage click in the visitor browser." : play.why,
              fixHow: play.steps.join(" "),
              fixSuggestion: play.steps[0] ?? suggestion(run.gremlinId),
              evidence: run.evidence,
            });
            await ctx.runMutation(internal.events.append, {
              raidId: args.raidId,
              gremlinRunId: run._id,
              actor: "arena",
              step: state,
              message: `${run.gremlinId} ${verdict.replace(/_/g, " ")}: ${play.what}`,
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
        await ctx.scheduler.runAfter(0, internal.seer.trigger, { gremlinRunId: run._id, issueId, raidId });
      }
    } finally {
      await flushSentry();
    }
  },
});

async function enrichEvidence(hit: SignalHit) {
  const org = sentryOrg();
  if (hit.evidence.issueId) {
    hit.evidence.issueUrl = hit.evidence.issueUrl ?? `https://${org}.sentry.io/issues/${hit.evidence.issueId}/`;
    const latest = await sentryFetch(`/api/0/organizations/${org}/issues/${hit.evidence.issueId}/events/latest/`);
    const record = asRecord(latest.body);
    const contexts = asRecord(record?.contexts);
    const trace = asRecord(contexts?.trace);
    if (typeof trace?.trace_id === "string") hit.evidence.traceId = trace.trace_id;
    const blob = JSON.stringify(latest.body ?? "");
    const replay = blob.match(/"replay_id"\s*:\s*"([a-f0-9]+)"/i);
    if (replay) hit.evidence.replayId = replay[1];
    const entries = Array.isArray(record?.entries) ? record.entries : [];
    const logs: string[] = [];
    for (const entry of entries) {
      const row = asRecord(entry);
      const crumbs = asRecord(row?.data)?.values;
      if (row?.type !== "breadcrumbs" || !Array.isArray(crumbs)) continue;
      for (const crumb of crumbs) {
        const text = asRecord(crumb)?.message;
        if (typeof text === "string" && text.trim()) logs.push(scrubString(text.slice(0, 180)));
      }
    }
    if (logs.length) hit.evidence.logLines = logs.slice(-3);
  }
  if (hit.evidence.traceId) {
    const trace = await sentryFetch(`/api/0/organizations/${org}/trace/${hit.evidence.traceId}/`);
    const spans = Array.isArray(trace.body) ? trace.body : issueList(trace.body);
    const mini = spans.slice(0, 8).map((span) => {
      const row = asRecord(span) ?? {};
      const start = Number(row.start_timestamp ?? row.timestamp ?? 0);
      const end = Number(row.timestamp ?? row.end_timestamp ?? start);
      const ms = start && end ? Math.max(0, Math.round((end - start) * (end < 1e12 ? 1000 : 1))) : Number(row["span.duration"] ?? 0);
      return { name: String(row.description ?? row["span.op"] ?? row.op ?? "span").slice(0, 60), ms: Number.isFinite(ms) ? ms : 0 };
    });
    if (mini.length) hit.evidence.spans = mini;
  }
}

function suggestion(id: string) {
  if (id === "G11") return "Create a metric monitor on checkout.total_mismatch > 0";
  if (id === "G07") return "Create a metric alert on shopbot.tokens per minute";
  if (id === "G02") return "Create a p95 latency alert on the pricing transaction";
  if (id === "G12") return "Upsert the inventory-sync cron monitor max runtime";
  return "Turn on the Sentry feature listed for this gremlin";
}

type SignalHit = {
  via: string;
  evidence: {
    issueId?: string;
    issueTitle?: string;
    issueUrl?: string;
    traceId?: string;
    replayId?: string;
    detail?: string;
    logLines?: string[];
    metricValue?: number;
    spans?: Array<{ name: string; ms: number }>;
  };
};

async function findSignal(
  gremlinId: string,
  raidId: string,
  detector: { kind: string; query: string },
  signals: Array<{ resource: string; summary: string; gremlinId?: string; sentryIssueId?: string; traceId?: string }>,
  landedAt: number,
  fixAppliedAt?: number,
): Promise<{ hit: SignalHit | null; apiError: boolean }> {
  const org = sentryOrg();
  let apiError = false;
  const watch = (result: { ok: boolean; status: number }) => {
    if (!result.ok && result.status !== 404) apiError = true;
  };
  const tagged = `raid_id:${raidId} ${detector.query}`;
  const local = signals.find((signal) => signal.gremlinId === gremlinId || signal.summary.includes(gremlinId));
  // Monitors open their own issues, which carry no raid tag. Only count one that moved after this attack (or after the fix).
  const monitorIssue = async (type: string, matches: (title: string) => boolean, since: number) => {
    const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?query=${encodeURIComponent(`issue.type:${type}`)}&limit=25&statsPeriod=24h`);
    watch(issues);
    return issueList(issues.body).find((row) => matches(String(row.title ?? "")) && Date.parse(String(row.lastSeen ?? "")) >= since);
  };
  if (gremlinId === "G11" || gremlinId === "G13") {
    const issue = gremlinId === "G11"
      ? await monitorIssue("metric_issue", (title) => title === "Gremlin Arena checkout.total_mismatch", Math.min(landedAt, fixAppliedAt ?? landedAt))
      : await monitorIssue("uptime_domain_failure", () => true, landedAt);
    if (!issue) return { hit: null, apiError };
    const issueId = String(issue.id ?? "");
    return {
      hit: {
        via: gremlinId === "G11" ? "F16" : "F15",
        evidence: {
          issueId,
          issueTitle: String(issue.title ?? "Monitor issue"),
          issueUrl: `https://${org}.sentry.io/issues/${issueId}/`,
          detail: gremlinId === "G11" ? "The metric monitor opened an issue for checkout.total_mismatch" : "The uptime monitor opened an issue",
        },
      },
      apiError: false,
    };
  }
  if (gremlinId === "G16") {
    const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?query=${encodeURIComponent(tagged)}&limit=5`);
    watch(issues);
    const issue = issueList(issues.body)[0];
    if (!issue) return { hit: null, apiError };
    const id = String(issue.id ?? "");
    const latest = await sentryFetch(`/api/0/issues/${id}/events/latest/`);
    const text = JSON.stringify(latest.body ?? "");
    const leaked = text.includes("4242 4242 4242 4242") || text.includes("4242424242424242");
    if (leaked) return { hit: null, apiError };
    return { hit: { via: "F21", evidence: { issueId: id, issueTitle: String(issue.title ?? "PII blocked"), detail: "Card and email arrived as [Filtered]" } }, apiError: false };
  }
  if (detector.kind === "replay") {
    const replays = await sentryFetch(
      `/api/0/organizations/${org}/replays/?per_page=5&statsPeriod=24h&query=${encodeURIComponent(`raid_id:${raidId} count_rage_clicks:>0`)}`,
    );
    watch(replays);
    const replay = issueList(replays.body)[0];
    if (typeof replay?.id === "string") {
      return { hit: { via: "F08", evidence: { replayId: replay.id, detail: `Session Replay recorded ${String(replay.count_rage_clicks ?? "the")} rage clicks`, issueTitle: "Rage click" } }, apiError: false };
    }
    return { hit: null, apiError };
  }
  if (detector.kind === "span" || detector.kind === "profile" || detector.kind === "log" || detector.kind === "metric") {
    const dataset = detector.kind === "log" ? "logs" : detector.kind === "metric" ? "tracemetrics" : "spans";
    const search = detector.kind === "metric" ? `raid_id:${raidId} metric.name:${detector.query}` : tagged;
    const events = await sentryFetch(
      `/api/0/organizations/${org}/events/?dataset=${dataset}&query=${encodeURIComponent(search)}&field=id&field=trace&per_page=5&statsPeriod=1h`,
    );
    watch(events);
    const rows = issueList(events.body);
    if (rows[0] || local) {
      const via = gremlinId === "G02" ? "F03" : gremlinId === "G07" ? "F07" : gremlinId === "G05" ? "F06" : gremlinId === "G04" ? "F10" : gremlinId === "G15" ? "F11" : "F24";
      return {
        hit: {
          via,
          evidence: {
            traceId: typeof rows[0]?.trace === "string" ? rows[0].trace : undefined,
            detail: `${detector.kind} query matched for ${gremlinId}`,
            logLines: detector.kind === "log" ? ["log dataset match"] : undefined,
            metricValue: detector.kind === "metric" ? 1 : undefined,
          },
        },
        apiError: false,
      };
    }
    return { hit: null, apiError };
  }
  if (detector.kind === "cron") {
    const checkins = await sentryFetch(`/api/0/organizations/${org}/monitors/${detector.query}/checkins/?per_page=10`);
    watch(checkins);
    const bad = issueList(checkins.body).find((row) => ["timeout", "missed", "error"].includes(String(row.status)) && Date.parse(String(row.dateCreated ?? "")) >= landedAt - 60_000);
    if (bad) {
      return { hit: { via: "F14", evidence: { detail: `Cron monitor ${detector.query} recorded a ${String(bad.status)} check-in` } }, apiError: false };
    }
    return { hit: null, apiError };
  }
  const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?query=${encodeURIComponent(tagged)}&limit=5`);
  watch(issues);
  const issue = issueList(issues.body)[0];
  if (!issue && !local?.sentryIssueId) return { hit: null, apiError };
  const issueId = String(issue?.id ?? local?.sentryIssueId ?? "");
  return {
    hit: {
      via: gremlinId === "G10" ? "F19" : gremlinId === "G18" ? "F12" : gremlinId === "G17" ? "F20" : "F01",
      evidence: {
        issueId,
        issueTitle: String(issue?.title ?? local?.summary ?? "Sentry issue"),
        issueUrl: issueId ? `https://${org}.sentry.io/issues/${issueId}/` : undefined,
        detail: scrubString(String(issue?.culprit ?? "issue search")),
      },
    },
    apiError: false,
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
