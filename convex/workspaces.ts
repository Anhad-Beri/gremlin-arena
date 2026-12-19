import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { rateLimiter } from "./raids";

async function sha256(value: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function requireWorkspace(ctx: QueryCtx | MutationCtx, secret: string) {
  const secretHash = await sha256(secret);
  const workspace = await ctx.db
    .query("workspaces")
    .withIndex("by_secret", (q) => q.eq("secretHash", secretHash))
    .unique();
  if (!workspace) throw new Error("Unknown workspace");
  return workspace;
}

export const create = mutation({
  args: { secret: v.string(), agentSecret: v.string() },
  handler: async (ctx, args) => {
    const limit = await rateLimiter.limit(ctx, "workspaceCalls");
    if (!limit.ok) throw new Error("Too many workspace calls. Wait a minute.");
    if (args.secret.length < 16) throw new Error("Workspace secret is too short");
    const id = await ctx.db.insert("workspaces", {
      secretHash: await sha256(args.secret),
      agentSecretHash: await sha256(args.agentSecret),
      createdAt: Date.now(),
    });
    return { workspaceId: id };
  },
});

export const saveOrg = mutation({
  args: { secret: v.string(), orgSlug: v.string(), region: v.string(), projectSlug: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const workspace = await requireWorkspace(ctx, args.secret);
    await ctx.db.patch(workspace._id, {
      orgSlug: args.orgSlug.trim(),
      region: args.region === "de.sentry.io" ? "de.sentry.io" : "sentry.io",
      projectSlug: args.projectSlug,
    });
  },
});

export const get = query({
  args: { secret: v.string() },
  handler: async (ctx, args) => {
    const workspace = await requireWorkspace(ctx, args.secret);
    const audits = await ctx.db.query("audits").withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id)).collect();
    const drills = await ctx.db.query("drills").withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id)).collect();
    const fixes = await ctx.db.query("fixes").withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id)).collect();
    const command = await ctx.db.query("agentCommands").withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspace._id)).collect();
    const lastFire = command.sort((a, b) => b.createdAt - a.createdAt)[0];
    return {
      liveFire: lastFire ? { status: lastFire.status, detail: lastFire.detail ?? "" } : null,
      fixes: fixes.map((row) => ({ id: row._id, key: row.key, title: row.title, change: row.change, url: row.url, status: row.status })),
      workspaceId: workspace._id,
      orgSlug: workspace.orgSlug ?? null,
      region: workspace.region ?? "sentry.io",
      projectSlug: workspace.projectSlug ?? null,
      hasToken: Boolean(workspace.tokenCipher),
      hasWriteToken: Boolean(workspace.writeTokenCipher),
      hasDsn: Boolean(workspace.dsnCipher),
      killed: Boolean(workspace.killed),
      auditProgress: workspace.auditProgress ?? "",
      audits: audits.map((audit) => ({ id: audit._id, status: audit.status, score: audit.score, shareToken: audit.shareToken, createdAt: audit.createdAt, demo: audit.demo, report: audit.report })),
      drills: drills.map((drill) => ({ id: drill._id, status: drill.status, score: drill.score, drillId: drill.drillId, createdAt: drill.createdAt, demo: drill.demo, report: drill.report })),
    };
  },
});

export const sharedReport = query({
  args: { shareToken: v.string() },
  handler: async (ctx, args) => {
    const audit = await ctx.db.query("audits").withIndex("by_share", (q) => q.eq("shareToken", args.shareToken)).unique();
    if (!audit) return null;
    return { score: audit.score, report: audit.report, createdAt: audit.createdAt, demo: audit.demo };
  },
});

export const remove = mutation({
  args: { secret: v.string() },
  handler: async (ctx, args) => {
    const workspace = await requireWorkspace(ctx, args.secret);
    const audits = await ctx.db.query("audits").withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id)).collect();
    const drills = await ctx.db.query("drills").withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id)).collect();
    const fixes = await ctx.db.query("fixes").withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id)).collect();
    for (const row of fixes) await ctx.db.delete(row._id);
    const commands = await ctx.db.query("agentCommands").withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspace._id)).collect();
    for (const row of audits) await ctx.db.delete(row._id);
    for (const row of drills) await ctx.db.delete(row._id);
    for (const row of commands) await ctx.db.delete(row._id);
    await ctx.db.delete(workspace._id);
  },
});

export const kill = mutation({
  args: { secret: v.string(), killed: v.boolean() },
  handler: async (ctx, args) => {
    const workspace = await requireWorkspace(ctx, args.secret);
    await ctx.db.patch(workspace._id, { killed: args.killed });
  },
});

export const storeCipher = internalMutation({
  args: { secret: v.string(), field: v.string(), cipher: v.string() },
  handler: async (ctx, args) => {
    const workspace = await requireWorkspace(ctx, args.secret);
    if (args.field === "token") await ctx.db.patch(workspace._id, { tokenCipher: args.cipher });
    if (args.field === "writeToken") await ctx.db.patch(workspace._id, { writeTokenCipher: args.cipher });
    if (args.field === "dsn") await ctx.db.patch(workspace._id, { dsnCipher: args.cipher });
    if (args.field === "agent") await ctx.db.patch(workspace._id, { agentCipher: args.cipher });
  },
});

export const internalGet = internalQuery({
  args: { secret: v.string() },
  handler: async (ctx, args) => requireWorkspace(ctx, args.secret),
});

export const byAgentHash = internalQuery({
  args: { agentSecretHash: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db.query("workspaces").withIndex("by_agent_secret", (q) => q.eq("agentSecretHash", args.agentSecretHash)).unique();
  },
});

export const setProgress = internalMutation({
  args: { workspaceId: v.id("workspaces"), progress: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.workspaceId, { auditProgress: args.progress });
  },
});

export const saveAudit = internalMutation({
  args: { workspaceId: v.id("workspaces"), score: v.number(), report: v.string(), demo: v.boolean() },
  handler: async (ctx, args) => {
    const shareToken = crypto.randomUUID().replace(/-/g, "");
    const id = await ctx.db.insert("audits", {
      workspaceId: args.workspaceId,
      status: "done",
      score: args.score,
      report: args.report,
      shareToken,
      createdAt: Date.now(),
      demo: args.demo,
    });
    return { id, shareToken };
  },
});

export const saveDrill = internalMutation({
  args: { workspaceId: v.id("workspaces"), score: v.number(), report: v.string(), drillId: v.string(), demo: v.boolean() },
  handler: async (ctx, args) => {
    return await ctx.db.insert("drills", {
      workspaceId: args.workspaceId,
      status: "done",
      score: args.score,
      report: args.report,
      drillId: args.drillId,
      createdAt: Date.now(),
      demo: args.demo,
    });
  },
});

export const enqueue = internalMutation({
  args: { workspaceId: v.id("workspaces"), payload: v.string(), signature: v.string(), expiresAt: v.number(), demo: v.boolean() },
  handler: async (ctx, args) => {
    return await ctx.db.insert("agentCommands", { ...args, status: "queued", createdAt: Date.now() });
  },
});

export const claim = internalMutation({
  // No workspace means the demo bakery's agent, which serves every workspace that uses the demo org.
  args: { workspaceId: v.optional(v.id("workspaces")) },
  handler: async (ctx, args) => {
    const { workspaceId } = args;
    if (workspaceId && (await ctx.db.get(workspaceId))?.killed) return [];
    const rows = await ctx.db
      .query("agentCommands")
      .withIndex("by_demo_status", (q) => q.eq("demo", !workspaceId).eq("status", "queued"))
      .filter((q) => (workspaceId ? q.eq(q.field("workspaceId"), workspaceId) : true))
      .take(5);
    const now = Date.now();
    const open = [];
    for (const row of rows) {
      if (row.expiresAt < now) {
        await ctx.db.patch(row._id, { status: "expired" });
        continue;
      }
      await ctx.db.patch(row._id, { status: "dispatched" });
      open.push({ id: row._id, payload: row.payload, signature: row.signature, expiresAt: row.expiresAt });
    }
    return open;
  },
});

export const finish = internalMutation({
  args: { commandId: v.id("agentCommands"), ok: v.boolean(), detail: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.commandId, { status: args.ok ? "done" : "failed", detail: args.detail.slice(0, 300) });
  },
});

