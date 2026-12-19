import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";

type Flag = { key: string; variant: string; expiresAt?: number };

let cache: { at: number; rows: Flag[] } = { at: 0, rows: [] };

export async function flags(): Promise<Flag[]> {
  if (Date.now() - cache.at < 2000) return cache.rows;
  const url = process.env.CONVEX_URL;
  if (!url) return cache.rows;
  try {
    const client = new ConvexHttpClient(url);
    const rows = (await client.query(api.flags.list, {})) as Flag[];
    cache = { at: Date.now(), rows };
    return rows;
  } catch {
    return cache.rows;
  }
}

export async function flagOn(key: string, fresh = false) {
  if (fresh) cache.at = 0;
  const rows = await flags();
  return rows.find((row) => row.key === key)?.variant === "on" || rows.find((row) => row.key === key)?.variant === "buggy";
}
