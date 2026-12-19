import { describe, expect, it } from "vitest";
import { scrubString, scrubValue } from "./scrub";

describe("scrubbers", () => {
  it("replaces a test card and an email", () => {
    const out = scrubString("card 4242 4242 4242 4242 for baker@example.com");
    expect(out).not.toContain("4242");
    expect(out).not.toContain("example.com");
    expect(out).toContain("[Filtered]");
  });

  it("keeps token counts, which are usage numbers and not secrets", () => {
    expect(scrubValue({ "gen_ai.usage.total_tokens": 7356, access_token: "abc" })).toEqual({ "gen_ai.usage.total_tokens": 7356, access_token: "[Filtered]" });
  });

  it("keeps a formatted log message readable and still scrubs it", () => {
    expect(scrubValue({ message: new String("G01 landed for baker@example.com") })).toEqual({ message: "G01 landed for [Filtered]" });
  });

  it("filters secret-shaped keys", () => {
    expect(scrubValue({ token: "abc", note: "ok" })).toEqual({ token: "[Filtered]", note: "ok" });
  });
});
