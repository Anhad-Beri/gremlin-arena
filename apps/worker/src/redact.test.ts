import { expect, test } from "vitest";
import { redact } from "./redact";

test("hides emails and IP addresses", () => {
  expect(redact("user a.b+c@example.co.uk from 203.0.113.7 and 2001:db8:0:0:0:0:0:1")).toBe("user [email] from [ip] and [ip]");
});

test("keeps timestamps, ids and durations", () => {
  const text = "2026-12-19T21:38:35Z GREMLIN-WORKER-16 took 4510.25 ms in 1fd001905b364e199fd502672122eb7e";
  expect(redact(text)).toBe(text);
});
