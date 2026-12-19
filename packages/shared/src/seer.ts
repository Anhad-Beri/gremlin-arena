type Rec = Record<string, unknown>;

function asRec(value: unknown): Rec | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : null;
}

// Seer's root cause object, the same shape in the API reply and in the webhook.
export function causeText(value: unknown): string | undefined {
  const cause = asRec(value);
  const parts = [cause?.headline, cause?.one_line_description].filter((part): part is string => typeof part === "string" && part.trim() !== "");
  return parts.length ? parts.map((part) => part.trim().replace(/\.?$/, ".")).join(" ") : undefined;
}

// Reply of GET /issues/{id}/autofix/. The root cause is an artifact on one of the agent's blocks.
export function readAutofix(body: unknown): { status?: string; failure?: string; cause?: string } {
  const run = asRec(asRec(body)?.autofix);
  if (!run) return {};
  let cause: string | undefined;
  for (const block of Array.isArray(run.blocks) ? run.blocks : []) {
    const artifacts = asRec(block)?.artifacts;
    for (const artifact of Array.isArray(artifacts) ? artifacts : []) {
      const row = asRec(artifact);
      if (row?.key === "root_cause") cause = causeText(row.data) ?? cause;
    }
  }
  return {
    status: typeof run.status === "string" ? run.status : undefined,
    failure: typeof run.failure_reason === "string" ? run.failure_reason : undefined,
    cause,
  };
}
