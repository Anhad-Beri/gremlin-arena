export type EvidenceParts = {
  signal: boolean;
  trace: boolean;
  replayOrLogs: boolean;
  seer: boolean;
};

export function speedFactor(ttdMs: number, windowMs: number): number {
  if (ttdMs <= 30_000) return 1;
  if (windowMs <= 30_000) return 0.5;
  if (ttdMs >= windowMs) return 0.5;
  const t = (ttdMs - 30_000) / (windowMs - 30_000);
  return 1 - 0.5 * t;
}

export function evidenceFactor(parts: EvidenceParts): number {
  return (parts.signal ? 0.5 : 0) + (parts.trace ? 0.15 : 0) + (parts.replayOrLogs ? 0.15 : 0) + (parts.seer ? 0.2 : 0);
}

export type ScoreOutcome = "detected" | "partial" | "miss" | "excluded";

export type ScoreRow = {
  weight: number;
  detected: boolean;
  outcome?: ScoreOutcome;
  ttdMs?: number;
  windowMs: number;
  evidence: EvidenceParts;
};

export function detectionScore(rows: ScoreRow[]): number {
  const scored = rows.filter((row) => (row.outcome ?? (row.detected ? "detected" : "miss")) !== "excluded");
  const denom = scored.reduce((sum, row) => sum + row.weight, 0);
  if (denom <= 0) return 0;
  const numer = scored.reduce((sum, row) => {
    const outcome = row.outcome ?? (row.detected ? "detected" : "miss");
    if ((outcome !== "detected" && outcome !== "partial") || row.ttdMs == null) return sum;
    const credit = outcome === "partial" ? 0.5 : 1;
    return sum + row.weight * credit * speedFactor(row.ttdMs, row.windowMs) * evidenceFactor(row.evidence);
  }, 0);
  return Math.round((100 * numer) / denom);
}
