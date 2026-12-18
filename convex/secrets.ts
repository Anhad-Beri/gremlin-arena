"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { encryptSecret } from "./lib/crypto";

export const save = action({
  args: { secret: v.string(), field: v.union(v.literal("token"), v.literal("writeToken"), v.literal("dsn"), v.literal("agent")), value: v.string() },
  handler: async (ctx, args) => {
    const cipher = await encryptSecret(args.value.trim());
    await ctx.runMutation(internal.workspaces.storeCipher, { secret: args.secret, field: args.field, cipher });
    return { ok: true };
  },
});
