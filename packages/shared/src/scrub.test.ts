import { describe, expect, it } from "vitest";
import { scrubString, scrubValue } from "./scrub";

describe("scrubbers", () => {
  it("replaces a test card and an email", () => {
    const out = scrubString("card 4242 4242 4242 4242 for baker@example.com");
    expect(out).not.toContain("4242");
    expect(out).not.toContain("example.com");
    expect(out).toContain("[Filtered]");
  });

  it("filters secret-shaped keys", () => {
    expect(scrubValue({ token: "abc", note: "ok" })).toEqual({ token: "[Filtered]", note: "ok" });
  });
});
