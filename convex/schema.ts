import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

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
  })
    .index("by_raid", ["raidId"])
    .index("by_state", ["state"]),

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
  }).index("by_run", ["gremlinRunId"]),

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
    orderId: v.id("orders"),
    status: v.string(),
    enqueuedAt: v.number(),
    startedAt: v.optional(v.number()),
    trace: v.optional(v.object({ sentryTrace: v.optional(v.string()), baggage: v.optional(v.string()) })),
  }).index("by_status", ["status"]),

  copilotMessages: defineTable({
    raidId: v.optional(v.id("raids")),
    role: v.string(),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_raid", ["raidId"]),
});
