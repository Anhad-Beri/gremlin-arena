export type ParsedDsn = {
  publicKey: string;
  host: string;
  projectId: string;
};

export function parseDsn(dsn: string): ParsedDsn | null {
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\//, "").split("/")[0];
    if (!url.username || !url.host || !projectId) return null;
    return { publicKey: url.username, host: url.host, projectId };
  } catch {
    return null;
  }
}

export function isAllowedSentryHost(host: string): boolean {
  return host === "sentry.io" || host.endsWith(".sentry.io");
}

export function tunnelEnvelopeUrl(dsn: string, allowedProjectIds: string[]): string | null {
  const parsed = parseDsn(dsn);
  if (!parsed) return null;
  if (!isAllowedSentryHost(parsed.host)) return null;
  if (!allowedProjectIds.includes(parsed.projectId)) return null;
  const forward = new URL(`https://${parsed.host}/api/${parsed.projectId}/envelope/`);
  forward.searchParams.set("sentry_key", parsed.publicKey);
  return forward.toString();
}

export function projectIdFromDsn(dsn: string | undefined): string | null {
  if (!dsn) return null;
  return parseDsn(dsn)?.projectId ?? null;
}
