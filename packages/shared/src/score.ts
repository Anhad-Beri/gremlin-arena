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

export type ScoreRow = {
  weight: number;
  detected: boolean;
  ttdMs?: number;
  windowMs: number;
  evidence: EvidenceParts;
};

export function detectionScore(rows: ScoreRow[]): number {
  const denom = rows.reduce((sum, row) => sum + row.weight, 0);
  if (denom <= 0) return 0;
  const numer = rows.reduce((sum, row) => {
    if (!row.detected || row.ttdMs == null) return sum;
    return sum + row.weight * speedFactor(row.ttdMs, row.windowMs) * evidenceFactor(row.evidence);
  }, 0);
  return Math.round((100 * numer) / denom);
}
