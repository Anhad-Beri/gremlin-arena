import { describe, expect, it } from "vitest";
import { detectionScore, evidenceFactor, speedFactor } from "./score";

describe("detection score", () => {
  it("gives full speed inside 30s", () => {
    expect(speedFactor(10_000, 120_000)).toBe(1);
  });

  it("ramps to 0.5 at the window", () => {
    expect(speedFactor(120_000, 120_000)).toBe(0.5);
  });

  it("weights evidence parts", () => {
    expect(evidenceFactor({ signal: true, trace: true, replayOrLogs: false, seer: true })).toBeCloseTo(0.85);
  });

  it("scores a detected gremlin over the weight sum", () => {
    const score = detectionScore([
      {
        weight: 1,
        detected: true,
        ttdMs: 10_000,
        windowMs: 120_000,
        evidence: { signal: true, trace: false, replayOrLogs: false, seer: false },
      },
      {
        weight: 2,
        detected: false,
        windowMs: 120_000,
        evidence: { signal: false, trace: false, replayOrLogs: false, seer: false },
      },
    ]);
    expect(score).toBe(17);
  });
});
