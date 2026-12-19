import * as Sentry from "@sentry/node";

type Item = { slug: string; name: string; priceCents: number };

const CATALOG: Item[] = [
  { slug: "sourdough", name: "Morning Sourdough", priceCents: 800 },
  { slug: "croissant", name: "Butter Croissant", priceCents: 450 },
  { slug: "cookie", name: "Rye Chocolate Cookie", priceCents: 350 },
  { slug: "bun", name: "Cardamom Bun", priceCents: 500 },
];

const cache = new Map<string, { item: Item; at: number }>();

export function listCatalog() {
  return CATALOG;
}

export function readCatalog(slug: string, raidId = "none") {
  const poisoned = cache.get("__poison__");
  if (poisoned && Date.now() - poisoned.at > 2 * 60_000) cache.delete("__poison__");
  else if (poisoned) {
    // SENTRY:F05-caches
    return Sentry.startSpan(
      {
        name: "cache.get catalog",
        op: "cache.get",
        attributes: { "cache.key": slug, "cache.hit": false, "cache.item_size": 0 },
      },
      () => {
        Sentry.metrics.count("catalog.cache.miss", 1, { attributes: { gremlin_id: "G04", raid_id: raidId } });
        return CATALOG.find((item) => item.slug === slug) ?? null;
      },
    );
  }
  const hit = cache.get(slug);
  return Sentry.startSpan(
    {
      name: hit ? "cache.get catalog" : "cache.put catalog",
      op: hit ? "cache.get" : "cache.put",
      attributes: {
        "cache.key": slug,
        "cache.hit": Boolean(hit),
        "cache.item_size": hit ? JSON.stringify(hit.item).length : 0,
      },
    },
    () => {
      if (hit) return hit.item;
      const item = CATALOG.find((row) => row.slug === slug) ?? null;
      if (item) cache.set(slug, { item, at: Date.now() });
      return item;
    },
  );
}

export function poisonCache() {
  cache.set("__poison__", { item: CATALOG[0], at: Date.now() });
  cache.clear();
  cache.set("__poison__", { item: CATALOG[0], at: Date.now() });
}

export function scoreRecommendations() {
  let score = 0;
  for (let i = 0; i < 8_000_000; i++) score += Math.sqrt(i % 97);
  return { featured: "sourdough", score: Math.round(score) };
}
