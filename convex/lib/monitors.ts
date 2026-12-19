"use node";

import { SENTRY_PROJECTS } from "../../packages/shared/src/projects";

// Every object the arena creates in Sentry carries this prefix, and undo refuses to touch anything without it.
export const PREFIX = "Gremlin Arena ";

export type FixSpec = {
  key: string;
  gremlinId: string;
  title: string;
  why: string;
  project?: string;
} & (
  | { kind: "metric"; name: string; dataset: string; eventTypes: string[]; aggregate: string; query: string; threshold: number }
  | { kind: "uptime"; name: string; url: string }
  | { kind: "scrubbing"; fields: string[] }
);

const EAP = "events_analytics_platform";

const SCRUB: FixSpec = {
  key: "scrub-pii",
  gremlinId: "G16",
  kind: "scrubbing",
  title: "Scrub emails and card fields before Sentry stores them",
  why: "Sentry's default scrubber removes card numbers, but it keeps email addresses.",
  fields: ["email", "card"],
};

const LATENCY: FixSpec = {
  key: "latency-p95",
  gremlinId: "G02",
  kind: "metric",
  title: "Monitor p95 latency above 3 seconds",
  why: "Slow requests are recorded, but nothing tells you about them.",
  name: `${PREFIX}latency p95`,
  dataset: EAP,
  eventTypes: ["trace_item_span"],
  aggregate: "p95(span.duration)",
  query: "span.op:http.server",
  threshold: 3000,
};

// Fixed lists: the browser picks keys from here and can never send its own monitor definition.
export function fixSpecs(demo: boolean): FixSpec[] {
  if (!demo) return [LATENCY, SCRUB];
  const project = SENTRY_PROJECTS.worker;
  return [
    {
      key: "total-mismatch",
      gremlinId: "G11",
      kind: "metric",
      title: "Monitor order totals that do not add up",
      why: "The wrong totals are counted in a metric, but no monitor watches it.",
      name: `${PREFIX}checkout.total_mismatch`,
      project,
      dataset: EAP,
      eventTypes: ["trace_item_metric"],
      aggregate: "sum(value,checkout.total_mismatch,counter,-)",
      query: "",
      threshold: 0,
    },
    {
      key: "shopbot-tokens",
      gremlinId: "G07",
      kind: "metric",
      title: "Monitor AI token use above 5,000 in 5 minutes",
      why: "The agent trace shows the burn, but nothing warns you about the bill.",
      name: `${PREFIX}shopbot.tokens`,
      project,
      dataset: EAP,
      eventTypes: ["trace_item_metric"],
      aggregate: "sum(value,shopbot.tokens,counter,-)",
      query: "",
      threshold: 5000,
    },
    { ...LATENCY, project },
    {
      key: "worker-uptime",
      gremlinId: "G13",
      kind: "uptime",
      title: "Check the worker's health page every minute",
      why: "If the worker goes down it cannot report its own errors.",
      name: `${PREFIX}worker healthz`,
      project,
      url: "https://gremlin-arena-production.up.railway.app/healthz",
    },
    { ...SCRUB, project },
  ];
}

export function metricDetectorBody(spec: Extract<FixSpec, { kind: "metric" }>) {
  return {
    name: spec.name,
    type: "metric_issue",
    description: "Created by Gremlin Arena. You can undo this from the arena or delete it here.",
    dataSources: [{
      queryType: 1,
      dataset: spec.dataset,
      environment: null,
      eventTypes: spec.eventTypes,
      aggregate: spec.aggregate,
      query: spec.query,
      timeWindow: 300,
    }],
    config: { detectionType: "static", thresholdPeriod: 1 },
    conditionGroup: {
      logicType: "any",
      conditions: [
        { type: "gt", comparison: spec.threshold, conditionResult: 75 },
        { type: "lte", comparison: spec.threshold, conditionResult: 0 },
      ],
    },
  };
}

export function ownerAlertBody(name: string, detectorId: string, userId: string) {
  return {
    name: `${name} alert`,
    enabled: true,
    environment: null,
    config: { frequency: 30 },
    detectorIds: [detectorId],
    triggers: {
      logicType: "any-short",
      conditions: ["first_seen_event", "reappeared_event", "regression_event"].map((type) => ({ type, comparison: true, conditionResult: true })),
      actions: [],
    },
    actionFilters: [{
      logicType: "any-short",
      conditions: [],
      actions: [{ type: "email", integrationId: null, data: {}, config: { targetType: "user", targetIdentifier: userId, targetDisplay: null }, status: "active" }],
    }],
  };
}
