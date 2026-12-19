import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const copilotToolValidator = v.object({ name: v.string(), detail: v.string(), ok: v.boolean(), ms: v.number() });

export const evidenceValidator = v.object({
  issueId: v.optional(v.string()),
  issueUrl: v.optional(v.string()),
  issueTitle: v.optional(v.string()),
  traceId: v.optional(v.string()),
  replayId: v.optional(v.string()),
  logLines: v.optional(v.array(v.string())),
  metricValue: v.optional(v.number()),
  seerRootCause: v.optional(v.string()),
  seerSolution: v.optional(v.string()),
  seerStatus: v.optional(v.string()),
  fixUrl: v.optional(v.string()),
  spans: v.optional(v.array(v.object({ name: v.string(), ms: v.number() }))),
  detail: v.optional(v.string()),
});

export default defineSchema({
  raids: defineTable({
    status: v.union(v.literal("queued"), v.literal("running"), v.literal("scoring"), v.literal("done")),
    mode: v.union(v.literal("standard"), v.literal("custom"), v.literal("commander")),
    gremlinIds: v.array(v.string()),
    goal: v.optional(v.string()),
    commanderPlan: v.optional(v.string()),
    score: v.optional(v.number()),
    avgTtdMs: v.optional(v.number()),
    traceId: v.optional(v.string()),
    createdAt: v.number(),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    hallOfFame: v.optional(v.boolean()),
    lastPolledAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"]),

  gremlinRuns: defineTable({
    raidId: v.id("raids"),
    gremlinId: v.string(),
    state: v.string(),
    launchedAt: v.optional(v.number()),
    landedAt: v.optional(v.number()),
    detectedAt: v.optional(v.number()),
    ttdMs: v.optional(v.number()),
    detectedVia: v.optional(v.string()),
    evidence: v.optional(evidenceValidator),
    fixSuggestion: v.optional(v.string()),
    fixAppliedAt: v.optional(v.number()),
    verdict: v.optional(v.string()),
    diagnosis: v.optional(v.string()),
    why: v.optional(v.string()),
    fixHow: v.optional(v.string()),
  })
    .index("by_raid", ["raidId"])
    .index("by_state", ["state"]),

  fixes: defineTable({
    raidId: v.optional(v.id("raids")),
    workspaceId: v.optional(v.id("workspaces")),
    gremlinRunId: v.optional(v.id("gremlinRuns")),
    key: v.string(),
    title: v.string(),
    change: v.union(v.literal("created"), v.literal("enabled"), v.literal("scrubbing")),
    project: v.string(),
    detectorId: v.optional(v.string()),
    workflowId: v.optional(v.string()),
    previous: v.optional(v.string()),
    url: v.string(),
    status: v.union(v.literal("applied"), v.literal("undone")),
    createdAt: v.number(),
    undoneAt: v.optional(v.number()),
  })
    .index("by_detector", ["detectorId"])
    .index("by_raid", ["raidId"])
    .index("by_workspace", ["workspaceId"]),

  sentrySignals: defineTable({
    source: v.union(v.literal("webhook"), v.literal("poll")),
    resource: v.string(),
    action: v.optional(v.string()),
    raidId: v.optional(v.id("raids")),
    gremlinId: v.optional(v.string()),
    summary: v.string(),
    sentryIssueId: v.optional(v.string()),
    traceId: v.optional(v.string()),
    receivedAt: v.number(),
    requestId: v.optional(v.string()),
    raw: v.optional(v.string()),
  })
    .index("by_raid", ["raidId"])
    .index("by_requestId", ["requestId"]),

  seerRuns: defineTable({
    gremlinRunId: v.id("gremlinRuns"),
    issueId: v.string(),
    status: v.string(),
    rootCause: v.optional(v.string()),
    solution: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_issue", ["issueId"])
    .index("by_run", ["gremlinRunId"]),

  flags: defineTable({
    key: v.string(),
    variant: v.string(),
    expiresAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  coverage: defineTable({
    featureId: v.string(),
    lastVerifiedAt: v.number(),
    raidId: v.optional(v.id("raids")),
  }).index("by_feature", ["featureId"]),

  products: defineTable({
    slug: v.string(),
    name: v.string(),
    priceCents: v.number(),
    description: v.string(),
  }).index("by_slug", ["slug"]),

  reviews: defineTable({
    productSlug: v.string(),
    author: v.string(),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_product", ["productSlug"]),

  carts: defineTable({
    visitorId: v.string(),
    items: v.array(v.object({ slug: v.string(), qty: v.number() })),
  }).index("by_visitor", ["visitorId"]),

  orders: defineTable({
    visitorId: v.string(),
    items: v.array(v.object({ slug: v.string(), qty: v.number(), priceCents: v.number() })),
    total: v.number(),
    expectedTotal: v.number(),
    status: v.string(),
    traceId: v.optional(v.string()),
    createdAt: v.number(),
    raidId: v.optional(v.string()),
  }).index("by_visitor", ["visitorId"]),

  fulfillmentJobs: defineTable({
    orderId: v.optional(v.id("orders")),
    raidId: v.optional(v.id("raids")),
    status: v.string(),
    enqueuedAt: v.number(),
    startedAt: v.optional(v.number()),
    trace: v.optional(v.object({ sentryTrace: v.optional(v.string()), baggage: v.optional(v.string()) })),
  }).index("by_status", ["status"]),

  raidEvents: defineTable({
    raidId: v.id("raids"),
    gremlinRunId: v.optional(v.id("gremlinRuns")),
    ts: v.number(),
    actor: v.string(),
    step: v.string(),
    message: v.string(),
    featureId: v.optional(v.string()),
  }).index("by_raid", ["raidId", "ts"]),

  workspaces: defineTable({
    secretHash: v.string(),
    orgSlug: v.optional(v.string()),
    region: v.optional(v.string()),
    tokenCipher: v.optional(v.string()),
    writeTokenCipher: v.optional(v.string()),
    dsnCipher: v.optional(v.string()),
    projectSlug: v.optional(v.string()),
    agentSecretHash: v.string(),
    agentCipher: v.optional(v.string()),
    killed: v.optional(v.boolean()),
    auditProgress: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_agent_secret", ["agentSecretHash"])
    .index("by_secret", ["secretHash"]),

  audits: defineTable({
    workspaceId: v.id("workspaces"),
    status: v.string(),
    score: v.optional(v.number()),
    report: v.optional(v.string()),
    shareToken: v.string(),
    createdAt: v.number(),
    demo: v.optional(v.boolean()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_share", ["shareToken"]),

  drills: defineTable({
    workspaceId: v.id("workspaces"),
    status: v.string(),
    score: v.optional(v.number()),
    report: v.optional(v.string()),
    drillId: v.string(),
    createdAt: v.number(),
    demo: v.optional(v.boolean()),
  }).index("by_workspace", ["workspaceId"]),

  agentCommands: defineTable({
    workspaceId: v.id("workspaces"),
    payload: v.string(),
    signature: v.string(),
    expiresAt: v.number(),
    status: v.string(),
    detail: v.optional(v.string()),
    demo: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_demo_status", ["demo", "status"])
    .index("by_workspace_status", ["workspaceId", "status"]),

  copilotMessages: defineTable({
    raidId: v.optional(v.id("raids")),
    role: v.string(),
    body: v.string(),
    // The Sentry MCP tools the model called for this answer, in order.
    tools: v.optional(v.array(copilotToolValidator)),
    createdAt: v.number(),
  }).index("by_raid", ["raidId"]),
});
