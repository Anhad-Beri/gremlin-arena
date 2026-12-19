export type Verdict =
  | "detected"
  | "attack_failed"
  | "unverified"
  | "recorded_unalerted"
  | "dropped"
  | "feature_off"
  | "true_blind";

export type FixPlay = {
  what: string;
  why: string;
  steps: string[];
  snippet?: string;
  deepLink?: string;
  apiFix?: "metric-monitor" | "issue-alert" | "cron-monitor" | "uptime-monitor";
};

const PLAYS: Record<string, Record<string, FixPlay>> = {
  G02: {
    true_blind: {
      what: "We held /api/price for 4.5s. No slow span showed up in Sentry, so latency would have gone unnoticed.",
      why: "Tracing is off, the span was sampled out, or the worker never started a span tagged gremlin_id:G02.",
      steps: ["Set tracesSampleRate above 0 on the worker.", "Confirm the molasses span is tagged gremlin_id and raid_id.", "Add a p95 latency monitor on that transaction."],
      snippet: "Sentry.init({ tracesSampleRate: 1 })",
      apiFix: "metric-monitor",
    },
    recorded_unalerted: {
      what: "Sentry recorded the slow span, but no latency alert would page anyone.",
      why: "A span is not a notification. Without a p95 monitor, Molasses is only visible if someone is already looking.",
      steps: ["Create a p95 monitor on transactions where gremlin_id:G02.", "Route the trigger to email or Slack."],
      apiFix: "metric-monitor",
    },
  },
  G07: {
    true_blind: {
      what: "ShopBot was pushed into a tool loop, and no gen_ai span or token metric was found.",
      why: "Agent tracing is off, or the furnace span was not tagged gremlin_id:G07.",
      steps: ["Keep Sentry.mastraIntegration() enabled.", "Emit gen_ai.invoke_agent with gen_ai.usage.total_tokens.", "Add a metric monitor on shopbot.tokens."],
      apiFix: "metric-monitor",
    },
  },
  G09: {
    attack_failed: {
      what: "The rage-click attack did not run in a real browser, so there is nothing for Session Replay to record.",
      why: "Anchor Browser needs ANCHOR_API_KEY and a public WEB_URL. A cloud browser cannot open localhost.",
      steps: ["Set ANCHOR_API_KEY on the worker.", "Set WEB_URL to the public shop origin.", "Re-run Rage Quitter."],
    },
    true_blind: {
      what: "The button was clicked, but no rage-click replay arrived.",
      why: "replaysSessionSampleRate is 0, or the shop page did not tag the replay with the raid id.",
      steps: ["Set replaysSessionSampleRate above 0.", "Open the shop with ?raid= so the replay is tagged.", "Confirm the Apply coupon button is the click target."],
      snippet: "Sentry.replayIntegration(); // replaysSessionSampleRate: 1 during a raid",
    },
  },
  G11: {
    true_blind: {
      what: "Order totals diverged and nothing threw. Sentry has the metric, but nobody is told.",
      why: "This is the intentional blind spot until a monitor on checkout.total_mismatch exists.",
      steps: ["Create a metric monitor for checkout.total_mismatch above 0.", "Re-run Silent Saboteur and confirm the alert."],
      apiFix: "metric-monitor",
    },
  },
};

const FALLBACK: FixPlay = {
  what: "Sentry did not produce the signal this gremlin is supposed to leave.",
  why: "The feature that should catch it is missing, sampled out, or not wired to an alert.",
  steps: ["Open the Sentry project for this service.", "Turn on the feature listed on the gremlin.", "Re-run this gremlin."],
};

export function playFor(gremlinId: string, verdict: string): FixPlay {
  return PLAYS[gremlinId]?.[verdict] ?? PLAYS[gremlinId]?.true_blind ?? FALLBACK;
}

export function outcomeForVerdict(verdict: string | undefined, detected: boolean): "detected" | "partial" | "miss" | "excluded" {
  if (detected || verdict === "detected") return "detected";
  if (verdict === "recorded_unalerted") return "partial";
  if (verdict === "attack_failed" || verdict === "unverified") return "excluded";
  return "miss";
}
