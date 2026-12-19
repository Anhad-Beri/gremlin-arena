import { describe, expect, it } from "vitest";
import { causeText, readAutofix } from "./seer";

// Trimmed from a real reply for the demo org.
const reply = {
  autofix: {
    status: "completed",
    failure_reason: null,
    blocks: [
      { id: "user-1", message: { role: "user", content: "Started Autofix" }, artifacts: [] },
      { id: "assistant-1", artifacts: [{ key: "root_cause", data: { headline: "Checkout trusts the cart", one_line_description: "cartTotal reads body.cart.items without a check.", five_whys: [] } }] },
    ],
  },
};

describe("readAutofix", () => {
  it("finds the root cause artifact", () => {
    expect(readAutofix(reply)).toEqual({ status: "completed", failure: undefined, cause: "Checkout trusts the cart. cartTotal reads body.cart.items without a check." });
  });
  it("has no cause while Seer is working or before it ran", () => {
    expect(readAutofix({ autofix: { status: "processing", blocks: [] } }).cause).toBeUndefined();
    expect(readAutofix({ autofix: null })).toEqual({});
  });
  it("ignores an empty cause", () => {
    expect(causeText({ headline: " " })).toBeUndefined();
  });
});
