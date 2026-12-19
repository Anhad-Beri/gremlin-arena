"use node";

import { SENTRY_ORG_SLUG } from "../../packages/shared/src/projects";
import { scrubString } from "../../packages/shared/src/scrub";

export function sentryOrg() {
  return process.env.SENTRY_ORG || SENTRY_ORG_SLUG;
}

export async function sentryFetch(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: unknown }> {
  const token = process.env.SENTRY_AUTH_TOKEN;
  if (!token) return { ok: false, status: 0, body: { error: "SENTRY_AUTH_TOKEN is not set" } };
  const send = () => fetch(`https://sentry.io${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  let res = await send();
  for (let attempt = 1; res.status === 429 && attempt <= 3; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    res = await send();
  }
  const text = await res.text();
  let body: unknown = text.slice(0, 1500);
  try {
    body = JSON.parse(text);
  } catch {
    body = scrubString(text.slice(0, 1500));
  }
  return { ok: res.ok, status: res.status, body };
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}

export function issueList(body: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(body)) return body.filter((item) => item && typeof item === "object") as Array<Record<string, unknown>>;
  const record = asRecord(body);
  const data = record?.data;
  if (Array.isArray(data)) return data.filter((item) => item && typeof item === "object") as Array<Record<string, unknown>>;
  return [];
}
