import { describe, expect, it } from "vitest";
import { tunnelEnvelopeUrl } from "./tunnel";

describe("tunnel allowlist", () => {
  it("forwards our project and rejects other hosts", () => {
    const dsn = "https://publickey@o123.ingest.us.sentry.io/456";
    expect(tunnelEnvelopeUrl(dsn, ["456"])).toContain("https://o123.ingest.us.sentry.io/api/456/envelope/");
    expect(tunnelEnvelopeUrl(dsn, ["999"])).toBeNull();
    expect(tunnelEnvelopeUrl("https://publickey@evil.example/456", ["456"])).toBeNull();
  });
});
