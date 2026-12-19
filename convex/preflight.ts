"use node";

import { v } from "convex/values";
import { GREMLINS } from "../packages/shared/src/gremlins";
import { action } from "./_generated/server";

export const check = action({
  args: { gremlinIds: v.array(v.string()) },
  handler: async (_ctx, args) => {
    const webhook = Boolean(process.env.SENTRY_WEBHOOK_SECRET);
    const anchor = Boolean(process.env.ANCHOR_API_KEY);
    const web = process.env.WEB_URL ?? "";
    const publicWeb = /^https:\/\//.test(web);
    return args.gremlinIds.map((id) => {
      const def = GREMLINS.find((gremlin) => gremlin.id === id);
      if (!def) return { id, status: "cant_run", why: "Unknown gremlin" };
      if (id === "G11") return { id, status: "likely_blind", why: "Each demo raid removes its monitor first, so you can see the blind spot, fix it and re-run." };
      if (id === "G09" && (!anchor || !publicWeb)) return { id, status: "cant_run", why: "Rage Quitter needs ANCHOR_API_KEY and a public https WEB_URL." };
      if (!webhook && (id === "G01" || id === "G06")) return { id, status: "ready", why: "Webhook is not connected. Detection will use the API poll." };
      return { id, status: "ready", why: `${def.name} can run. ${def.signal}` };
    });
  },
});
