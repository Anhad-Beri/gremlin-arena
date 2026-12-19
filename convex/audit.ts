"use node";

import { v } from "convex/values";
import { GREMLINS } from "../packages/shared/src/gremlins";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { decryptSecret } from "./lib/crypto";

type Grade = "Covered" | "Partial" | "Blind" | "Unknown";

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
        await ctx.runMutation(internal.workspaces.setProgress, { workspaceId: workspace._id, progress: "Checking 1 of 18: projects…" });

        const projects = await sentryGet(host, token, `/api/0/organizations/${org}/projects/`);
        const projectSlug = Array.isArray(projects.body) ? String((projects.body[0] as { slug?: string })?.slug ?? "") : "";
        const project = projectSlug ? await sentryGet(host, token, `/api/0/projects/${org}/${projectSlug}/`) : { ok: false, status: 0, body: null, text: "" };
        const issues = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?statsPeriod=7d&limit=20`);
        const nPlusOne = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?statsPeriod=7d&limit=5&query=${encodeURIComponent("N+1")}`);
        const replays = await sentryGet(host, token, `/api/0/organizations/${org}/replays/?statsPeriod=7d&per_page=5`);
        const rage = await sentryGet(host, token, `/api/0/organizations/${org}/replays/?statsPeriod=7d&per_page=5&query=${encodeURIComponent("count_rage_clicks:>0")}`);
        const monitors = await sentryGet(host, token, `/api/0/organizations/${org}/monitors/`);
        const detectors = await sentryGet(host, token, `/api/0/organizations/${org}/detectors/`);
        const spans = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=spans&statsPeriod=7d&per_page=1&field=id`);
        const cacheSpans = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=spans&statsPeriod=7d&per_page=1&field=id&query=${encodeURIComponent("span.op:cache.*")}`);
        const logs = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=logs&statsPeriod=7d&per_page=1&field=id`);
        const feedback = await sentryGet(host, token, `/api/0/organizations/${org}/issues/?statsPeriod=7d&limit=5&query=${encodeURIComponent("issue.category:feedback")}`);
        const profiles = await sentryGet(host, token, `/api/0/organizations/${org}/events/?dataset=profileFunctions&statsPeriod=7d&per_page=1&field=id`);
        type Detector = { name?: string; type?: string; enabled?: boolean; projectId?: string | null; workflowIds?: string[] };
        const detectorRows = Array.isArray(detectors.body) ? detectors.body as Detector[] : [];
        const activeDetectors = detectorRows.filter((row) => row.enabled !== false);
        // An issue-stream alert routes every issue in its project, including the ones monitors open.
        const routed = (row: Detector) =>
          Boolean(row.workflowIds?.length) ||
          activeDetectors.some((stream) => stream.type === "issue_stream" && stream.workflowIds?.length && stream.projectId === row.projectId);
        const gradeMonitor = (label: string, match: (row: Detector) => boolean): { grade: Grade; why: string } => {
          const on = activeDetectors.filter(match);
          if (on.some(routed)) return { grade: "Covered", why: `An active monitor for ${label} is connected to an alert.` };
          if (on.length) return { grade: "Partial", why: `A monitor for ${label} exists, but no alert is connected, so nobody is told.` };
          if (detectorRows.some(match)) return { grade: "Blind", why: `A monitor for ${label} exists but is switched off.` };
          return { grade: "Blind", why: `No monitor for ${label} was found.` };
        };
        const detectorText = JSON.stringify(activeDetectors);
        const projectText = project.ok ? JSON.stringify(project.body) : "";

        const rows = [];
        for (const [index, gremlin] of GREMLINS.entries()) {
          await ctx.runMutation(internal.workspaces.setProgress, {
            workspaceId: workspace._id,
            progress: `Checking ${index + 1} of 18: ${gremlin.name}…`,
          });
          let grade: Grade = "Unknown";
          let why = "The API response was not enough to grade this check.";
          if (!projects.ok) {
            why = `Project list failed with HTTP ${projects.status}.`;
          } else if (gremlin.id === "G03") {
            if (nPlusOne.ok && countOf(nPlusOne.body) > 0) {
              grade = "Covered";
              why = "An N+1 performance issue is present in the last 7 days.";
            } else if (spans.ok && countOf(spans.body) > 0) {
              grade = "Partial";
              why = "Spans arrive, so repeated calls show up in a trace. No N+1 issue was opened in the last 7 days.";
            } else {
              grade = "Blind";
              why = "No spans and no N+1 issue in the last 7 days.";
            }
          } else if (gremlin.id === "G04") {
            grade = cacheSpans.ok ? (countOf(cacheSpans.body) > 0 ? "Partial" : "Blind") : "Unknown";
            why = grade === "Partial" ? "Cache spans arrive, so misses are recorded. Nothing alerts on them." : cacheSpans.ok ? "No cache spans arrived in the last 7 days." : `Cache span search failed with HTTP ${cacheSpans.status}.`;
          } else if (gremlin.id === "G16") {
            if (/dataScrubber|scrubIPAddresses|sensitiveFields|relayPiiConfig/i.test(projectText)) {
              const scrubOn = /"dataScrubber"\s*:\s*true/.test(projectText) || /sensitiveFields/.test(projectText);
              grade = scrubOn ? "Partial" : "Blind";
              why = scrubOn ? "Project scrubbing settings are on. The drill reads a stored event back to confirm [Filtered]." : "Project settings do not show data scrubbing enabled.";
            } else {
              grade = "Unknown";
              why = "Project settings did not include scrubbing fields. Run the drill to read an event back.";
            }
          } else if (gremlin.id === "G17") {
            grade = "Unknown";
            why = "The API cannot show whether a browser tunnel is configured. A live event through the tunnel is the proof.";
          } else if (gremlin.detector.kind === "issue" || gremlin.detector.kind === "csp") {
            if (!issues.ok) {
              why = `Issue search failed with HTTP ${issues.status}.`;
            } else if (countOf(issues.body) > 0) {
              grade = "Partial";
              why = "Error issues arrived in the last 7 days. That does not prove this specific failure is tagged and alerted.";
            } else {
              grade = "Blind";
              why = "No issues arrived in the last 7 days.";
            }
          } else if (gremlin.detector.kind === "span" || gremlin.detector.kind === "profile") {
            if (gremlin.id === "G15" && profiles.ok && countOf(profiles.body) > 0) {
              grade = "Covered";
              why = "Profile data arrived in the last 7 days.";
            } else if (spans.ok && countOf(spans.body) > 0) {
              const monitored = gremlin.id === "G02" ? /p95|pricing/i.test(detectorText) : true;
              grade = monitored ? "Partial" : "Partial";
              why = gremlin.id === "G02" && !/p95|pricing/i.test(detectorText)
                ? "Spans arrive, but no p95 monitor was found."
                : "Spans arrive. A raid is still required to prove this query matches.";
            } else {
              grade = spans.ok ? "Blind" : "Unknown";
              why = spans.ok ? "No spans arrived in the last 7 days." : `Span search failed with HTTP ${spans.status}.`;
            }
          } else if (gremlin.detector.kind === "replay") {
            if (rage.ok && countOf(rage.body) > 0) {
              grade = "Covered";
              why = "A replay with rage clicks arrived in the last 7 days.";
            } else if (replays.ok && countOf(replays.body) > 0) {
              grade = "Partial";
              why = "Replays arrive, but none with rage clicks were found.";
            } else {
              grade = replays.ok ? "Blind" : "Unknown";
              why = replays.ok ? "No replays arrived in the last 7 days." : `Replay search failed with HTTP ${replays.status}.`;
            }
          } else if (gremlin.detector.kind === "log") {
            grade = logs.ok && countOf(logs.body) > 0 ? "Covered" : logs.ok ? "Blind" : "Unknown";
            why = grade === "Covered" ? "Logs are searchable in the last 7 days." : logs.ok ? "No logs arrived in the last 7 days." : `Log search failed with HTTP ${logs.status}.`;
          } else if (gremlin.detector.kind === "cron") {
            grade = monitors.ok && countOf(monitors.body) > 0 ? "Covered" : monitors.ok ? "Blind" : "Unknown";
            why = grade === "Covered" ? "At least one cron monitor exists." : monitors.ok ? "No cron monitors exist." : `Cron monitor list failed with HTTP ${monitors.status}.`;
          } else if (gremlin.detector.kind === "feedback") {
            grade = feedback.ok && countOf(feedback.body) > 0 ? "Covered" : feedback.ok ? "Blind" : "Unknown";
            why = grade === "Covered" ? "A feedback issue arrived in the last 7 days." : feedback.ok ? "No feedback issue arrived in the last 7 days." : `Feedback search failed with HTTP ${feedback.status}.`;
          } else if (gremlin.detector.kind === "metric" || gremlin.detector.kind === "alert") {
            if (!detectors.ok) {
              why = `Monitor list failed with HTTP ${detectors.status}.`;
            } else {
              const needle = gremlin.detector.query;
              const result = gremlin.id === "G13"
                ? gradeMonitor("uptime", (row) => String(row.type ?? "").includes("uptime"))
                : gradeMonitor(needle, (row) => JSON.stringify(row).includes(needle));
              grade = result.grade;
              why = result.why;
            }
          }
          rows.push({ id: gremlin.id, name: gremlin.name, grade, why, fix: gremlin.signal, check: gremlin.attack });
        }
        const covered = rows.filter((row) => row.grade === "Covered").length;
        const partial = rows.filter((row) => row.grade === "Partial").length;
        const score = Math.round((100 * (covered + partial * 0.5)) / rows.length);
        const report = JSON.stringify({ org, host, rows, score, checkedAt: Date.now() });
        const saved = await ctx.runMutation(internal.workspaces.saveAudit, {
          workspaceId: workspace._id,
          score,
          report,
          demo: Boolean(args.demo),
        });
        await ctx.runMutation(internal.workspaces.setProgress, { workspaceId: workspace._id, progress: "" });
        Sentry.metrics.distribution("audit.duration_ms", Date.now() - started, { attributes: { demo: String(Boolean(args.demo)) } });
        return { score, shareToken: saved.shareToken, report };
      });
    } finally {
      await flushSentry();
    }
  },
});
