"use node";

import { v } from "convex/values";
import { hmacSha256Hex } from "../packages/shared/src/hmac";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { decryptSecret } from "./lib/crypto";

export const enqueue = action({
  args: { secret: v.string(), gremlinId: v.string() },
  handler: async (ctx, args): Promise<{ id: string }> => {
    const workspace = await ctx.runQuery(internal.workspaces.internalGet, { secret: args.secret });
    if (!workspace.agentCipher) throw new Error("Workspace has no agent secret");
    if (workspace.killed) throw new Error("Kill switch is on");
    const agentSecret = await decryptSecret(workspace.agentCipher);
    const payload = JSON.stringify({
      gremlinId: args.gremlinId,
      exp: Date.now() + 3 * 60_000,
      nonce: crypto.randomUUID(),
    });
    const signature = await hmacSha256Hex(agentSecret, payload);
    const id = await ctx.runMutation(internal.workspaces.enqueue, {
      workspaceId: workspace._id,
      payload,
      signature,
      expiresAt: Date.now() + 3 * 60_000,
    });
    return { id: String(id) };
  },
});
