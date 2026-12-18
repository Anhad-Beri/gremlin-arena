import { hmacSha256Hex, safeEqual } from "@gremlin/shared";

export type ChaosHandler = (payload: { gremlinId: string; raidId?: string }) => Promise<{ ok: boolean; detail: string }>;

const handlers = new Map<string, ChaosHandler>();

export function registerChaos(gremlinId: string, handler: ChaosHandler) {
  handlers.set(gremlinId, handler);
}

export async function runSignedCommand(agentSecret: string, payload: string, signature: string) {
  // SENTRY:F33-agent-telemetry
  if (process.env.NODE_ENV === "production" && process.env.GREMLIN_ALLOW_PRODUCTION !== "true") {
    return { ok: false, detail: "Agent refused to run because NODE_ENV is production" };
  }
  const expected = await hmacSha256Hex(agentSecret, payload);
  if (!safeEqual(expected, signature)) return { ok: false, detail: "Bad command signature" };
  const body = JSON.parse(payload) as { gremlinId?: string; exp?: number; raidId?: string };
  if (!body.gremlinId || !body.exp || body.exp < Date.now()) return { ok: false, detail: "Command expired" };
  const handler = handlers.get(body.gremlinId) ?? handlers.get("*");
  if (!handler) return { ok: false, detail: `No chaos handler for ${body.gremlinId}` };
  return await handler({ gremlinId: body.gremlinId, raidId: body.raidId });
}

export function initGremlinAgent(options: { convexSite: string; secret: string; allowInProduction?: boolean }) {
  if (process.env.NODE_ENV === "production" && !options.allowInProduction) {
    return { stop() {} };
  }
  if (options.allowInProduction) process.env.GREMLIN_ALLOW_PRODUCTION = "true";
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      const res = await fetch(`${options.convexSite}/agent/poll`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ secret: options.secret }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { killed?: boolean; commands?: Array<{ id: string; payload: string; signature: string }> };
      if (data.killed) return;
      for (const command of data.commands ?? []) {
        const result = await runSignedCommand(options.secret, command.payload, command.signature);
        await fetch(`${options.convexSite}/agent/result`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ secret: options.secret, commandId: command.id, ok: result.ok, detail: result.detail }),
        });
      }
    } catch {
      // The next poll retries. Do not log the workspace secret.
    }
  };
  const timer = setInterval(() => void tick(), 4000);
  void tick();
  return {
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}
