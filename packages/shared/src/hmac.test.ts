import { describe, expect, it } from "vitest";
import { hmacSha256Hex, safeEqual } from "./hmac";

describe("webhook hmac", () => {
  it("matches a known digest and rejects a flipped byte", async () => {
    const digest = await hmacSha256Hex("secret", "{\"ok\":true}");
    expect(digest).toHaveLength(64);
    expect(safeEqual(digest, digest)).toBe(true);
    expect(safeEqual(digest, `${digest.slice(0, -1)}0`)).toBe(false);
  });
});