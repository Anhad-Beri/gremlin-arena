"use node";

import { v } from "convex/values";
import { playFor } from "../packages/shared/src/fixes";
import { BROWSER_WAIT, gremlinById, windowFor } from "../packages/shared/src/gremlins";
import { scrubString } from "../packages/shared/src/scrub";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { asRecord, issueList, sentryFetch, sentryOrg } from "./lib/sentryApi";

// Caught by an error event carrying the raid's tags, so an error webhook alone proves these.
const ERROR_GREMLINS = new Set(["G01", "G06", "G08", "G14"]);
// Prompt Injector is a guardrail doing its job. There is no bug for Seer to explain.
const SEER_GREMLINS = new Set(["G01", "G08", "G14"]);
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
        const waiting = bundle.runs.filter((run) => run.state === "landed" || run.state === "attacking");
        await Promise.all(Array.from({ length: 4 }, async () => {
          for (let run = waiting.shift(); run; run = waiting.shift()) await checkRun(ctx, run);
        }));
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

async function checkRun(ctx: ActionCtx, run: Doc<"gremlinRuns">) {
  const { raidId } = run;
  const def = gremlinById(run.gremlinId);
  const windowMs = windowFor(def, Boolean(run.fixAppliedAt));
  const looked = await findSignal(run, def.detector);
  if (looked.hit) {
    await caught(ctx, run, looked.hit, Date.now());
    return;
  }
  const noteKey = run._id as string;
  if (Date.now() - (pollNotes.get(noteKey) ?? 0) > 10_000) {
    pollNotes.set(noteKey, Date.now());
    await ctx.runMutation(internal.events.append, {
      raidId,
      gremlinRunId: run._id,
      actor: "sentry",
      step: "listening",
      message: `GET ${def.detector.kind} ${def.detector.query} → ${looked.apiError ? "API error" : "0 matches"}, retry in 10s`,
    });
  }
  if (!run.landedAt) return;
  const detail = run.evidence?.detail;
  const overdue = Date.now() - run.landedAt > windowMs;
  const anchorFallback = run.gremlinId === "G09" && /Anchor HTTP|ANCHOR_API_KEY|public WEB_URL/i.test(detail ?? "");
  // These two can still succeed from a visitor's browser, so give them the whole window.
  const needsBrowser = anchorFallback || detail === BROWSER_WAIT;
  if (!overdue && (needsBrowser || !attackFailed(detail))) return;
  const verdict = needsBrowser || attackFailed(detail) ? "attack_failed" : looked.apiError ? "unverified" : "true_blind";
  const play = playFor(run.gremlinId, verdict);
  const state = verdict === "true_blind" ? "blind_spot" : "inconclusive";
  await ctx.runMutation(internal.runState.setState, {
    runId: run._id,
    state,
    verdict,
    diagnosis: detail === BROWSER_WAIT ? "No raid page was open to run this browser attack, so it does not count." : verdict === "attack_failed" ? (detail ?? play.what) : play.what,
    why: anchorFallback ? "Anchor could not open a session. The raid then tried the rage click in the visitor browser." : play.why,
    fixHow: play.steps.join(" "),
    fixSuggestion: play.steps[0] ?? suggestion(run.gremlinId),
  });
  await ctx.runMutation(internal.events.append, {
    raidId,
    gremlinRunId: run._id,
    actor: "arena",
    step: state,
    message: `${run.gremlinId} ${verdict.replace(/_/g, " ")}: ${play.what}`,
  });
}

async function caught(ctx: ActionCtx, run: Doc<"gremlinRuns">, hit: SignalHit, at: number) {
  await enrichEvidence(hit);
  const won = await ctx.runMutation(internal.runState.markDetected, { runId: run._id, via: hit.via, at, evidence: hit.evidence });
  if (!won) return;
  if (run.gremlinId === "G11") await ctx.runMutation(internal.flags.clear, { key: "chaos:G11", force: true });
  Sentry.metrics.distribution("detection.ttd_ms", won.ttdMs, { attributes: { gremlin_id: run.gremlinId, detected_via: hit.via } });
  await ctx.runMutation(internal.coverage.mark, { featureId: hit.via, raidId: run.raidId });
  if (hit.via !== "F23") {
    await ctx.runMutation(internal.detectionMutations.record, {
      raidId: run.raidId,
      gremlinId: run.gremlinId,
      summary: hit.evidence.issueTitle ?? hit.evidence.detail ?? "Sentry signal",
      sentryIssueId: hit.evidence.issueId,
      traceId: hit.evidence.traceId,
    });
  }
  if (hit.evidence.issueId && SEER_GREMLINS.has(run.gremlinId)) {
    await ctx.scheduler.runAfter(0, internal.seer.trigger, { gremlinRunId: run._id, issueId: hit.evidence.issueId, raidId: run.raidId });
  }
}

export const ingestWebhook = internalAction({
  args: { signalId: v.id("sentrySignals") },
  handler: async (ctx, args) => {
    initSentry();
    try {
      const row = await ctx.runQuery(internal.detectionMutations.getSignal, { signalId: args.signalId });
      if (!row?.raidId || !row.gremlinId) return;
      // A signed webhook matched to a raid is proof on its own, even if the poll saw the signal first.
      await ctx.runMutation(internal.coverage.mark, { featureId: "F23", raidId: row.raidId });
      if (!ERROR_GREMLINS.has(row.gremlinId)) return;
      const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: row.raidId });
      const run = bundle?.runs.find((item) => item.gremlinId === row.gremlinId);
      if (!run?.launchedAt || row.receivedAt < run.launchedAt) return;
      await caught(ctx, run, {
        via: "F23",
        evidence: { issueId: row.sentryIssueId, issueTitle: row.summary, traceId: row.traceId, detail: "Sentry pushed this error to the arena by webhook" },
      }, row.receivedAt);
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

async function findSignal(run: Doc<"gremlinRuns">, detector: { kind: string; query: string }): Promise<{ hit: SignalHit | null; apiError: boolean }> {
  const { gremlinId, raidId, fixAppliedAt } = run;
  const launchedAt = run.launchedAt ?? Date.now();
  const landedAt = run.landedAt ?? Date.now();
  const org = sentryOrg();
  let apiError = false;
  const watch = (result: { ok: boolean; status: number }) => {
    if (!result.ok && result.status !== 404) apiError = true;
  };
  // Only look at this launch. A re-run must not be caught by what the first run left behind.
  const events = async (dataset: string, query: string, fields: string[], perPage = 5) => {
    const since = new Date(launchedAt - 2000).toISOString().slice(0, 19);
    const until = new Date(Date.now() + 60_000).toISOString().slice(0, 19);
    const result = await sentryFetch(
      `/api/0/organizations/${org}/events/?dataset=${dataset}&start=${since}&end=${until}&per_page=${perPage}&query=${encodeURIComponent(query)}${fields.map((field) => `&field=${encodeURIComponent(field)}`).join("")}`,
    );
    watch(result);
    return issueList(result.body);
  };
  const tagged = `raid_id:${raidId} ${detector.query}`;
  const errorFields = ["id", "issue.id", "title", "trace", "timestamp"];
  const errorHit = (via: string, row: Record<string, unknown>, detail: string) => ({
    hit: { via, evidence: { issueId: String(row["issue.id"] ?? ""), issueTitle: String(row.title ?? "Sentry issue"), traceId: typeof row.trace === "string" ? row.trace : undefined, detail } },
    apiError: false,
  });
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
    const [row] = await events("errors", tagged, errorFields);
    if (!row) return { hit: null, apiError };
    const stored = await sentryFetch(`/api/0/projects/${org}/gremlin-worker/events/${String(row.id)}/`);
    watch(stored);
    const text = JSON.stringify(stored.body ?? "");
    const leaked = /4242 ?4242 ?4242 ?4242/.test(text) || text.includes("baker@example.com");
    if (!stored.ok || leaked || !text.includes("[Filtered]")) return { hit: null, apiError };
    return errorHit("F21", row, "Card and email arrived as [Filtered]");
  }
  if (gremlinId === "G03") {
    // One parent span tagged with the raid, then the repeated calls inside its trace.
    const [parent] = await events("spans", tagged, ["id", "trace"]);
    if (typeof parent?.trace !== "string") return { hit: null, apiError };
    const calls = await events("spans", `trace:${parent.trace} span.op:http.client span.description:"GET *api/price*"`, ["id"], 50);
    if (calls.length < 10) return { hit: null, apiError };
    return { hit: { via: "F03", evidence: { traceId: parent.trace, detail: `One trace shows ${calls.length} separate price calls` } }, apiError: false };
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
    const [row] = await events(dataset, search, ["id", "trace"]);
    if (!row) return { hit: null, apiError };
    const via = gremlinId === "G02" ? "F03" : gremlinId === "G07" ? "F07" : gremlinId === "G05" ? "F06" : gremlinId === "G04" ? "F10" : gremlinId === "G15" ? "F11" : "F24";
    return {
      hit: {
        via,
        evidence: {
          traceId: typeof row.trace === "string" ? row.trace : undefined,
          detail: `${detector.kind} query matched for ${gremlinId}`,
          metricValue: detector.kind === "metric" ? 1 : undefined,
        },
      },
      apiError: false,
    };
  }
  if (detector.kind === "cron") {
    const checkins = await sentryFetch(`/api/0/organizations/${org}/monitors/${detector.query}/checkins/?per_page=10`);
    watch(checkins);
    const bad = issueList(checkins.body).find((row) => row.status === "timeout" && Date.parse(String(row.dateCreated ?? "")) >= landedAt - 60_000);
    if (bad) {
      return { hit: { via: "F14", evidence: { detail: `Cron monitor ${detector.query} recorded a ${String(bad.status)} check-in` } }, apiError: false };
    }
    return { hit: null, apiError };
  }
  if (detector.kind === "feedback") {
    const issues = await sentryFetch(`/api/0/organizations/${org}/issues/?limit=5&statsPeriod=24h&query=${encodeURIComponent(`issue.category:feedback ${tagged}`)}`);
    watch(issues);
    const issue = issueList(issues.body).find((row) => Date.parse(String(row.lastSeen ?? "")) >= launchedAt - 2000);
    if (!issue) return { hit: null, apiError };
    return { hit: { via: "F12", evidence: { issueId: String(issue.id), issueTitle: String(issue.title ?? "User feedback"), detail: "The customer's message reached the feedback inbox" } }, apiError: false };
  }
  if (detector.kind === "csp") {
    // The browser writes this report itself, so it carries the page address instead of our tags.
    const [row] = await events("errors", `${detector.query} url:"*${raidId}*"`, errorFields);
    return row ? errorHit("F19", row, "The browser blocked the injected script and reported it") : { hit: null, apiError };
  }
  const [row] = await events("errors", tagged, errorFields);
  if (!row) return { hit: null, apiError };
  return errorHit(gremlinId === "G17" ? "F20" : "F01", row, gremlinId === "G17" ? "The event arrived through the Convex tunnel" : gremlinId === "G14" ? "The error names the new-checkout flag that was on" : "An error tagged with this raid became an issue");
}
