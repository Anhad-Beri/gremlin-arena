"use node";

import { v } from "convex/values";
import { parseDsn } from "../packages/shared/src/tunnel";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { decryptSecret } from "./lib/crypto";
import { PREFIX, fixSpecs, metricDetectorBody, ownerAlertBody, type FixSpec } from "./lib/monitors";
import { flushSentry, initSentry, Sentry } from "./lib/sentry";
import { sentryOrg } from "./lib/sentryApi";

// Either a demo raid (always the demo org) or a visitor's own workspace.
const target = { raidId: v.optional(v.id("raids")), secret: v.optional(v.string()) };
type Target = { raidId?: Id<"raids">; secret?: string };
type RunTarget = Target & { runId?: Id<"gremlinRuns"> };
type Detector = { id: string; name?: string; type?: string; enabled?: boolean; projectId?: string };
type Reply = { ok: boolean; status: number; body: unknown };
type Conn = {
  org: string;
  demo: boolean;
  canWrite: boolean;
  projectSlug?: string;
  workspaceId?: Id<"workspaces">;
  call: (path: string, method?: string, body?: unknown) => Promise<Reply>;
};

export type PlanItem = { key: string; gremlinId: string; title: string; why: string; status: "missing" | "off" | "done" | "unknown"; action: string };
export type FixResult = { key: string; ok: boolean; detail: string; url: string | null };

function caller(host: string, token: string): Conn["call"] {
  return async (path, method = "GET", body) => {
    const res = await fetch(`https://${host}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = text.slice(0, 300);
    try {
      parsed = JSON.parse(text);
    } catch {
      // Deletes return an empty body.
    }
    return { ok: res.ok, status: res.status, body: parsed };
  };
}

async function connect(ctx: ActionCtx, args: Target): Promise<Conn> {
  const workspace: Doc<"workspaces"> | null = args.secret && !args.raidId ? await ctx.runQuery(internal.workspaces.internalGet, { secret: args.secret }) : null;
  if (!args.raidId && !workspace) throw new Error("Nothing to fix was selected");
  if (!workspace?.tokenCipher || !workspace.orgSlug) {
    const token = process.env.SENTRY_AUTH_TOKEN;
    if (!token) throw new Error("The demo org token is not configured");
    return { org: sentryOrg(), demo: true, canWrite: true, workspaceId: workspace?._id, call: caller("sentry.io", token) };
  }
  const call = caller(workspace.region || "sentry.io", await decryptSecret(workspace.writeTokenCipher ?? workspace.tokenCipher));
  const projects = await call(`/api/0/organizations/${workspace.orgSlug}/projects/`);
  const rows = Array.isArray(projects.body) ? projects.body as Array<{ id: string; slug: string }> : [];
  const dsnProject = workspace.dsnCipher ? parseDsn(await decryptSecret(workspace.dsnCipher))?.projectId : undefined;
  return {
    org: workspace.orgSlug,
    demo: false,
    canWrite: Boolean(workspace.writeTokenCipher),
    projectSlug: rows.find((row) => String(row.id) === dsnProject)?.slug ?? rows[0]?.slug,
    workspaceId: workspace._id,
    call,
  };
}

function reason(res: Reply) {
  if (res.status === 401 || res.status === 403) return "Sentry refused the change. The token needs write access to alerts and projects.";
  return `Sentry returned HTTP ${res.status}: ${JSON.stringify(res.body ?? "").slice(0, 200)}`;
}

async function detectors(conn: Conn) {
  const res = await conn.call(`/api/0/organizations/${conn.org}/detectors/`);
  if (!res.ok || !Array.isArray(res.body)) throw new Error(`Sentry would not list monitors (HTTP ${res.status}).`);
  return res.body as Detector[];
}

async function sensitiveFields(conn: Conn, project: string) {
  const res = await conn.call(`/api/0/projects/${conn.org}/${project}/`);
  if (!res.ok) throw new Error(reason(res));
  return (res.body as { sensitiveFields?: string[] }).sensitiveFields ?? [];
}

async function inspect(conn: Conn, spec: FixSpec, existing: Detector[]): Promise<PlanItem> {
  const base = { key: spec.key, gremlinId: spec.gremlinId, title: spec.title, why: spec.why };
  const project = spec.project ?? conn.projectSlug;
  if (!project) return { ...base, status: "unknown", action: "No Sentry project was found for this token." };
  if (spec.kind === "scrubbing") {
    const fields = await sensitiveFields(conn, project);
    const missing = spec.fields.filter((field) => !fields.includes(field));
    return missing.length
      ? { ...base, status: "missing", action: `Add ${missing.join(" and ")} to the sensitive fields of ${project}` }
      : { ...base, status: "done", action: "Already scrubbed" };
  }
  const found = existing.find((row) => row.name === spec.name);
  if (found?.enabled) return { ...base, status: "done", action: "Already switched on" };
  if (found) return { ...base, status: "off", action: `Switch on the monitor "${spec.name}" in ${project}` };
  return { ...base, status: "missing", action: `Create the monitor "${spec.name}" in ${project}` };
}

export const plan = action({
  args: target,
  handler: async (ctx, args): Promise<{ org: string; demo: boolean; canWrite: boolean; items: PlanItem[] }> => {
    const conn = await connect(ctx, args);
    const existing = await detectors(conn);
    const items = await Promise.all(fixSpecs(conn.demo).map((spec) => inspect(conn, spec, existing)));
    return { org: conn.org, demo: conn.demo, canWrite: conn.canWrite, items };
  },
});

export const apply = action({
  args: { ...target, keys: v.array(v.string()), confirmed: v.boolean(), runId: v.optional(v.id("gremlinRuns")) },
  handler: async (ctx, args): Promise<FixResult[]> => {
    if (!args.confirmed) throw new Error("Confirm the fix plan first");
    await ctx.runMutation(internal.fixState.limit, {});
    initSentry();
    try {
      // SENTRY:F16-alerts
      return await Sentry.startSpan({ name: "fix.apply", op: "fix", attributes: { "fix.keys": args.keys.join(",") } }, async () => {
        const conn = await connect(ctx, args);
        if (!conn.canWrite) throw new Error("Add a write token to apply fixes. The audit token can only read.");
        const existing = await detectors(conn);
        const results: FixResult[] = [];
        for (const spec of fixSpecs(conn.demo).filter((item) => args.keys.includes(item.key))) {
          const result = await applyOne(ctx, conn, spec, existing, args).catch((error: unknown) => ({
            key: spec.key,
            ok: false,
            detail: error instanceof Error ? error.message : "The fix failed",
            url: null,
          }));
          results.push(result);
          if (args.raidId) {
            await ctx.runMutation(internal.events.append, {
              raidId: args.raidId,
              gremlinRunId: args.runId,
              actor: "arena",
              step: "fix",
              message: `${result.ok ? "Fix applied" : "Fix failed"}: ${result.detail}`,
              featureId: "F16",
            });
          }
        }
        return results;
      });
    } finally {
      await flushSentry();
    }
  },
});

async function applyOne(ctx: ActionCtx, conn: Conn, spec: FixSpec, existing: Detector[], args: RunTarget): Promise<FixResult> {
  const project = spec.project ?? conn.projectSlug;
  if (!project) throw new Error("No Sentry project was found for this token.");
  const owner = { raidId: args.raidId, workspaceId: conn.workspaceId, gremlinRunId: args.runId, key: spec.key, title: spec.title, project };

  if (spec.kind === "scrubbing") {
    const url = `https://${conn.org}.sentry.io/settings/projects/${project}/security-and-privacy/`;
    const before = await sensitiveFields(conn, project);
    const added = spec.fields.filter((field) => !before.includes(field));
    if (!added.length) return { key: spec.key, ok: true, detail: "Those fields were already scrubbed", url };
    const res = await conn.call(`/api/0/projects/${conn.org}/${project}/`, "PUT", { sensitiveFields: [...before, ...added] });
    if (!res.ok) throw new Error(reason(res));
    await ctx.runMutation(internal.fixState.record, { ...owner, change: "scrubbing", previous: JSON.stringify(added), url });
    return { key: spec.key, ok: true, detail: `${added.join(" and ")} will be scrubbed from new events in ${project}. Sentry can take a few minutes to start`, url };
  }

  const monitorUrl = (id: string) => `https://${conn.org}.sentry.io/monitors/${id}/`;
  const found = existing.find((row) => row.name === spec.name);
  if (found?.enabled) {
    await markFixed(ctx, spec, args);
    return { key: spec.key, ok: true, detail: `"${spec.name}" was already switched on`, url: monitorUrl(found.id) };
  }
  if (found) {
    const res = await conn.call(`/api/0/organizations/${conn.org}/detectors/${found.id}/`, "PUT", { id: found.id, enabled: true });
    if (!res.ok) throw new Error(reason(res));
    await ctx.runMutation(internal.fixState.record, { ...owner, change: "enabled", detectorId: found.id, url: monitorUrl(found.id) });
    await markFixed(ctx, spec, args);
    return { key: spec.key, ok: true, detail: `Switched on "${spec.name}"`, url: monitorUrl(found.id) };
  }

  const res = spec.kind === "uptime"
    ? await conn.call(`/api/0/projects/${conn.org}/${project}/uptime/`, "POST", { name: spec.name, url: spec.url, method: "GET", intervalSeconds: 60, timeoutMs: 10_000, environment: "production", owner: null })
    : await conn.call(`/api/0/organizations/${conn.org}/projects/${project}/detectors/`, "POST", metricDetectorBody(spec));
  const detectorId = (res.body as { id?: string } | null)?.id;
  if (!res.ok || !detectorId) throw new Error(reason(res));
  // New alerts email only the person who owns the token.
  const me = await conn.call("/api/0/users/me/");
  const userId = (me.body as { id?: string } | null)?.id;
  const alert = me.ok && userId
    ? await conn.call(`/api/0/organizations/${conn.org}/workflows/`, "POST", ownerAlertBody(spec.name, String(detectorId), String(userId)))
    : null;
  const workflowId = alert?.ok ? (alert.body as { id?: string }).id : undefined;
  await ctx.runMutation(internal.fixState.record, { ...owner, change: "created", detectorId: String(detectorId), workflowId, url: monitorUrl(detectorId) });
  await markFixed(ctx, spec, args);
  return {
    key: spec.key,
    ok: true,
    detail: `Created "${spec.name}"${workflowId ? ". It emails only the token owner" : ". No alert could be attached, so connect one in Sentry"}`,
    url: monitorUrl(detectorId),
  };
}

async function markFixed(ctx: ActionCtx, spec: FixSpec, args: RunTarget) {
  if (!args.raidId) return;
  const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
  const run = bundle?.runs.find((item) => item.gremlinId === spec.gremlinId);
  if (run) await ctx.runMutation(internal.runState.setState, { runId: run._id, state: run.state, fixAppliedAt: Date.now() });
}

export const undo = action({
  args: { ...target, fixId: v.id("fixes") },
  handler: async (ctx, args): Promise<{ ok: boolean; detail: string }> => {
    await ctx.runMutation(internal.fixState.limit, {});
    const fix = await ctx.runQuery(internal.fixState.get, { fixId: args.fixId });
    if (!fix || fix.status !== "applied") return { ok: false, detail: "This fix was already undone." };
    const conn = await connect(ctx, args);
    const owns = args.raidId ? fix.raidId === args.raidId : Boolean(conn.workspaceId) && fix.workspaceId === conn.workspaceId;
    if (!owns) throw new Error("That fix belongs to another session");
    if (fix.change === "scrubbing") {
      const added = JSON.parse(fix.previous ?? "[]") as string[];
      const now = await sensitiveFields(conn, fix.project);
      const res = await conn.call(`/api/0/projects/${conn.org}/${fix.project}/`, "PUT", { sensitiveFields: now.filter((field) => !added.includes(field)) });
      if (!res.ok) return { ok: false, detail: reason(res) };
    } else {
      const path = `/api/0/organizations/${conn.org}/detectors/${fix.detectorId}/`;
      const current = await conn.call(path);
      if (current.status !== 404) {
        if (!current.ok) return { ok: false, detail: reason(current) };
        if (!String((current.body as Detector).name ?? "").startsWith(PREFIX)) return { ok: false, detail: "That monitor was renamed, so the arena left it alone." };
        const res = fix.change === "created" ? await conn.call(path, "DELETE") : await conn.call(path, "PUT", { id: fix.detectorId, enabled: false });
        if (!res.ok) return { ok: false, detail: reason(res) };
      }
      if (fix.workflowId) await conn.call(`/api/0/organizations/${conn.org}/workflows/${fix.workflowId}/`, "DELETE");
    }
    await ctx.runMutation(internal.fixState.markUndone, { fixId: args.fixId });
    return { ok: true, detail: fix.change === "enabled" ? "Switched back off" : fix.change === "created" ? "Removed from Sentry" : "Scrubbing fields restored" };
  },
});

// Demo raids start without the mismatch monitor, so every visitor sees the blind spot and can fix it.
// It is deleted, not switched off: Sentry does not let anyone resolve a monitor's issue by hand, and a monitor
// paused with an open issue may never open another. Only the arena's own monitor, matched by exact name, is touched.
export const resetBlindSpot = internalAction({
  args: { raidId: v.id("raids") },
  handler: async (ctx, args): Promise<null> => {
    const conn = await connect(ctx, { raidId: args.raidId });
    const name = `${PREFIX}checkout.total_mismatch`;
    for (const found of (await detectors(conn)).filter((row) => row.name === name)) {
      const removed = await conn.call(`/api/0/organizations/${conn.org}/detectors/${found.id}/`, "DELETE");
      if (!removed.ok && removed.status !== 404) throw new Error(reason(removed));
      const workflowIds = await ctx.runMutation(internal.fixState.retireDetector, { detectorId: found.id });
      for (const id of workflowIds) await conn.call(`/api/0/organizations/${conn.org}/workflows/${id}/`, "DELETE");
      await ctx.runMutation(internal.events.append, {
        raidId: args.raidId,
        actor: "arena",
        step: "setup",
        message: "Removed the arena's checkout.total_mismatch monitor so this raid starts with a real blind spot.",
      });
    }
    return null;
  },
});

export const rerun = action({
  args: { runId: v.id("gremlinRuns"), raidId: v.id("raids"), gremlinId: v.string() },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    const bundle = await ctx.runQuery(internal.runState.bundle, { raidId: args.raidId });
    const run = bundle?.runs.find((item) => item._id === args.runId);
    if (!run || run.gremlinId !== args.gremlinId) throw new Error("Unknown gremlin run");
    if (bundle?.raid.hallOfFame) throw new Error("Recorded raids cannot be re-run. Launch a new one.");
    if (["queued", "attacking", "landed"].includes(run.state)) return { ok: true };
    await ctx.runMutation(internal.raids.reopen, { raidId: args.raidId });
    await ctx.scheduler.runAfter(0, internal.gremlinActions.rerun, args);
    return { ok: true };
  },
});
