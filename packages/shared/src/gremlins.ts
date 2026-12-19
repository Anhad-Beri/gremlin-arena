export type Priority = "P0" | "P1" | "P2";

export type DetectorKind =
  | "issue"
  | "span"
  | "replay"
  | "log"
  | "metric"
  | "cron"
  | "csp"
  | "feedback"
  | "profile"
  | "alert";

export type GremlinDef = {
  id: string;
  name: string;
  attack: string;
  signal: string;
  features: string[];
  priority: Priority;
  weight: number;
  windowMs: number;
  detector: { kind: DetectorKind; query: string };
};

const MIN = 60_000;

// These attacks happen in a visitor's browser. Until an open raid page runs one, there is nothing for Sentry to catch.
export const BROWSER_GREMLINS = ["G10", "G17", "G18"];
export const BROWSER_WAIT = "Waiting for an open raid page to run this attack";
export const BROWSER_RAN = "An open raid page ran this attack";

// Span-based gremlins get 4 minutes: Sentry indexed their spans in anything from 27 to 126 seconds on the demo org.
export const GREMLINS: GremlinDef[] = [
  {
    id: "G01",
    name: "Null Pixie",
    attack: "Sends a malformed cart payload to checkout",
    signal: "TypeError issue tagged raid_id, then Seer RCA",
    features: ["F01", "F03", "F25"],
    priority: "P0",
    weight: 1,
    windowMs: 120_000,
    detector: { kind: "issue", query: "gremlin_id:G01" },
  },
  {
    id: "G02",
    name: "Molasses",
    attack: "Adds 3–8s latency to the pricing API",
    signal: "Slow span and a p95 latency alert",
    features: ["F03", "F04", "F16"],
    priority: "P0",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "span", query: "gremlin_id:G02" },
  },
  {
    id: "G03",
    name: "Echo Chamber",
    attack: "Fetches each product price one by one",
    signal: "A dozen identical price calls under one span",
    features: ["F03"],
    priority: "P1",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "span", query: "gremlin_id:G03" },
  },
  {
    id: "G04",
    name: "Cache Goblin",
    attack: "Poisons the catalog cache",
    signal: "Cache misses counted in a metric",
    features: ["F05", "F10"],
    priority: "P1",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "metric", query: "catalog.cache.miss" },
  },
  {
    id: "G05",
    name: "Queue Clog",
    attack: "Floods fulfillment jobs with a slow consumer",
    signal: "Queue latency spike",
    features: ["F06"],
    priority: "P1",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "span", query: "gremlin_id:G05 span.op:queue.process messaging.message.receive.latency:>3000" },
  },
  {
    id: "G06",
    name: "Prompt Injector",
    attack: "Hides a refund instruction in a review ShopBot reads",
    signal: "Blocked issueRefund tool span plus a guardrail warning",
    features: ["F07", "F09", "F01"],
    priority: "P0",
    weight: 2,
    windowMs: 120_000,
    detector: { kind: "issue", query: "gremlin_id:G06 level:error" },
  },
  {
    id: "G07",
    name: "Token Furnace",
    attack: "Pushes ShopBot into a bounded tool-call loop",
    signal: "Token usage spike on the agent trace",
    features: ["F07", "F10", "F16"],
    priority: "P0",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "span", query: "gremlin_id:G07" },
  },
  {
    id: "G08",
    name: "Broken Tool",
    attack: "checkInventory returns malformed JSON",
    signal: "Failed tool span and an error issue",
    features: ["F07", "F01"],
    priority: "P1",
    weight: 1,
    windowMs: 120_000,
    detector: { kind: "issue", query: "gremlin_id:G08" },
  },
  {
    id: "G09",
    name: "Rage Quitter",
    attack: "A cloud browser rage-clicks the dead Apply coupon button",
    signal: "Rage click issue and a Session Replay",
    features: ["F08"],
    priority: "P0",
    weight: 1,
    windowMs: 180_000,
    detector: { kind: "replay", query: "count_rage_clicks:>0" },
  },
  {
    id: "G10",
    name: "Script Kiddie",
    attack: "Posts a review that tries to inject an inline script",
    signal: "CSP violation report",
    features: ["F19", "F09"],
    priority: "P1",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "csp", query: "event.type:csp" },
  },
  {
    id: "G11",
    name: "Silent Saboteur",
    attack: "Corrupts order totals without throwing",
    signal: "Metric monitor on checkout.total_mismatch (blind until the monitor exists)",
    features: ["F10", "F09", "F16", "F24"],
    priority: "P0",
    weight: 2,
    windowMs: 120_000,
    detector: { kind: "alert", query: "checkout.total_mismatch" },
  },
  {
    id: "G12",
    name: "Clock Stopper",
    attack: "Makes inventory-sync hang past its max runtime",
    signal: "Cron monitor timeout",
    features: ["F14"],
    priority: "P1",
    weight: 1,
    windowMs: 8 * MIN,
    detector: { kind: "cron", query: "inventory-sync" },
  },
  {
    id: "G13",
    name: "Blackout",
    attack: "Worker /healthz returns 503",
    signal: "Uptime monitor alert",
    features: ["F15"],
    priority: "P2",
    weight: 1,
    windowMs: 8 * MIN,
    detector: { kind: "alert", query: "healthz" },
  },
  {
    id: "G14",
    name: "Flag Flipper",
    attack: "Flips new-checkout to the buggy variant",
    signal: "Error carrying feature-flag context",
    features: ["F13", "F01"],
    priority: "P1",
    weight: 1,
    windowMs: 120_000,
    detector: { kind: "issue", query: "gremlin_id:G14 flags[new-checkout]:true" },
  },
  {
    id: "G15",
    name: "CPU Hog",
    attack: "Burns CPU in scoreRecommendations()",
    signal: "Profile flame graph of the hot function",
    features: ["F11"],
    priority: "P1",
    weight: 1,
    windowMs: 4 * MIN,
    detector: { kind: "profile", query: "gremlin_id:G15 has:profiler.id" },
  },
  {
    id: "G16",
    name: "Data Leaker",
    attack: "Stuffs a test card number and email into error context",
    signal: "Event arrives with PII replaced by [Filtered]",
    features: ["F21"],
    priority: "P1",
    weight: 2,
    windowMs: 120_000,
    detector: { kind: "issue", query: "gremlin_id:G16" },
  },
  {
    id: "G17",
    name: "Ad-Block Ninja",
    attack: "Blocks requests to *.sentry.io",
    signal: "Events still arrive through the Convex tunnel",
    features: ["F20"],
    priority: "P2",
    weight: 1,
    windowMs: 120_000,
    detector: { kind: "issue", query: "gremlin_id:G17 project:gremlin-web" },
  },
  {
    id: "G18",
    name: "Angry Customer",
    attack: "Submits the feedback widget on a broken page",
    signal: "User Feedback issue linked to the replay",
    features: ["F12", "F08"],
    priority: "P1",
    weight: 1,
    windowMs: 180_000,
    detector: { kind: "feedback", query: "gremlin_id:G18" },
  },
];

// Sentry checks metric monitors over a 5-minute window. Measured on the demo org, a new one took 4 to 7 minutes to open an issue.
export const MONITOR_WINDOW_MS = 10 * MIN;

export function windowFor(def: GremlinDef, fixed: boolean): number {
  return fixed && def.id === "G11" ? MONITOR_WINDOW_MS : def.windowMs;
}

export const STANDARD_IDS = ["G01", "G02", "G06", "G07", "G09", "G11"];

export function gremlinById(id: string): GremlinDef {
  const found = GREMLINS.find((gremlin) => gremlin.id === id);
  if (!found) throw new Error(`Unknown gremlin ${id}`);
  return found;
}

export const SENTRY_FEATURES: { id: string; name: string; usedFor: string; gremlins: string }[] = [
  { id: "F01", name: "Issues, tags, context, fingerprints", usedFor: "baseline detection", gremlins: "G01 G06 G08 G14" },
  { id: "F02", name: "React error handling", usedFor: "resilient victim UI", gremlins: "G01" },
  { id: "F03", name: "Distributed tracing (browser to Convex to worker to LLM)", usedFor: "locate the slow hop", gremlins: "G02 G03" },
  { id: "F04", name: "Performance issues and Web Vitals", usedFor: "slow pages", gremlins: "G02" },
  { id: "F05", name: "Caches insight", usedFor: "cache sabotage", gremlins: "G04" },
  { id: "F06", name: "Queues insight", usedFor: "queue flood", gremlins: "G05" },
  { id: "F07", name: "AI Agent Tracing and Conversations", usedFor: "agent attacks", gremlins: "G06 G07 G08" },
  { id: "F08", name: "Session Replay and rage clicks", usedFor: "UI frustration", gremlins: "G09 G18" },
  { id: "F09", name: "Logs", usedFor: "silent failures and audit trail", gremlins: "G11 G06" },
  { id: "F10", name: "Metrics", usedFor: "silent corruption and TTD", gremlins: "G11 G07 G04" },
  { id: "F11", name: "Profiling", usedFor: "CPU hotspots", gremlins: "G15" },
  { id: "F12", name: "User Feedback", usedFor: "human signals", gremlins: "G18" },
  { id: "F13", name: "Feature Flags", usedFor: "bad flag rollouts", gremlins: "G14" },
  { id: "F14", name: "Crons", usedFor: "stuck jobs", gremlins: "G12" },
  { id: "F15", name: "Uptime", usedFor: "outages", gremlins: "G13" },
  { id: "F16", name: "Alerts and monitors as code", usedFor: "Fix in Sentry", gremlins: "G02 G07 G11" },
  { id: "F17", name: "Releases, source maps, commits, deploys", usedFor: "readable traces", gremlins: "all" },
  { id: "F18", name: "Environments and sampling", usedFor: "cost control", gremlins: "all" },
  { id: "F19", name: "CSP reporting", usedFor: "XSS attempts", gremlins: "G10" },
  { id: "F20", name: "Tunnel via Convex", usedFor: "ad-blocker resilience", gremlins: "G17" },
  { id: "F21", name: "Data scrubbing", usedFor: "PII leak prevention", gremlins: "G16" },
  { id: "F22", name: "Attachments", usedFor: "raid manifests", gremlins: "G01" },
  { id: "F23", name: "Integration Platform webhooks", usedFor: "real-time push detection", gremlins: "all" },
  { id: "F24", name: "REST API", usedFor: "pull detection", gremlins: "all" },
  { id: "F25", name: "Seer", usedFor: "root cause", gremlins: "G01 G08 G14" },
  { id: "F26", name: "Sentry MCP", usedFor: "Incident Copilot", gremlins: "all" },
  { id: "F27", name: "Sentry CLI", usedFor: "dev loop and CI", gremlins: "n/a" },
  { id: "F28", name: "Dashboards as code", usedFor: "resilience dashboard", gremlins: "all" },
  { id: "F29", name: "Ownership and suspect commits", usedFor: "routing", gremlins: "all" },
  { id: "F30", name: "Convex native Sentry integration", usedFor: "Convex function errors", gremlins: "optional" },
  { id: "F31", name: "Setup Audit via REST API", usedFor: "grade a Sentry org without sending traffic", gremlins: "all" },
  { id: "F32", name: "Drill client", usedFor: "synthetic events on a scoped NodeClient", gremlins: "drill" },
  { id: "F33", name: "Agent package telemetry", usedFor: "live fire inside the user's app", gremlins: "live fire" },
];
