import { mutation } from "./_generated/server";

const PRODUCTS = [
  { slug: "sourdough", name: "Morning Sourdough", priceCents: 800, description: "Crackly crust, baked before dawn." },
  { slug: "croissant", name: "Butter Croissant", priceCents: 450, description: "Laminated until it shatters." },
  { slug: "cookie", name: "Rye Chocolate Cookie", priceCents: 350, description: "Sea salt on top." },
  { slug: "bun", name: "Cardamom Bun", priceCents: 500, description: "Sticky, floral, gone by noon." },
];

export const run = mutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("products").take(1);
    if (existing.length === 0) {
      for (const product of PRODUCTS) await ctx.db.insert("products", product);
      await ctx.db.insert("reviews", {
        productSlug: "sourdough",
        author: "Mina",
        body: "Best loaf on the block.",
        createdAt: Date.now(),
      });
    }
    const checkout = await ctx.db
      .query("flags")
      .withIndex("by_key", (q) => q.eq("key", "new-checkout"))
      .unique();
    if (!checkout) {
      await ctx.db.insert("flags", { key: "new-checkout", variant: "stable", updatedAt: Date.now() });
    }

    const fame = await ctx.db
      .query("raids")
      .withIndex("by_status", (q) => q.eq("status", "done"))
      .collect();
    if (!fame.some((raid) => raid.hallOfFame)) {
      const raidId = await ctx.db.insert("raids", {
        status: "done",
        mode: "standard",
        gremlinIds: ["G01", "G02", "G06", "G07", "G09", "G11"],
        score: 74,
        avgTtdMs: 18000,
        createdAt: Date.now() - 86_400_000,
        startedAt: Date.now() - 86_400_000,
        endedAt: Date.now() - 86_300_000,
        hallOfFame: true,
        commanderPlan: "Seeded Hall of Fame raid so the report is viewable while a live raid is cooling down.",
      });
      const samples = [
        ["G01", "detected", "F01", 4200],
        ["G02", "detected", "F03", 9100],
        ["G06", "detected", "F07", 14000],
        ["G07", "detected", "F10", 22000],
        ["G09", "detected", "F08", 31000],
        ["G11", "blind_spot", undefined, undefined],
      ] as const;
      for (const [gremlinId, state, via, ttd] of samples) {
        await ctx.db.insert("gremlinRuns", {
          raidId,
          gremlinId,
          state,
          launchedAt: Date.now() - 86_400_000,
          landedAt: Date.now() - 86_390_000,
          detectedAt: state === "detected" ? Date.now() - 86_380_000 : undefined,
          ttdMs: ttd,
          detectedVia: via,
          evidence:
            state === "detected"
              ? { issueTitle: `${gremlinId} caught in the recorded demo`, detail: "Seeded evidence, not a live Sentry event." }
              : { detail: "No metric monitor was configured. This is the blind-spot beat." },
          fixSuggestion: gremlinId === "G11" ? "Create a metric monitor on checkout.total_mismatch > 0" : undefined,
        });
      }
    }
    return { ok: true };
  },
});
