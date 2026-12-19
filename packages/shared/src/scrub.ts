const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const CARD = /\b(?:\d{4}[ -]?){3}\d{4}\b/g;
const SECRET = /\b(?:sk-|sntrys_|sntryu_|xai-)[A-Za-z0-9_-]{8,}\b/g;

export function scrubString(input: string): string {
  return input.replace(EMAIL, "[Filtered]").replace(CARD, "[Filtered]").replace(SECRET, "[Filtered]");
}

export function scrubValue(value: unknown): unknown {
  if (typeof value === "string") return scrubString(value);
  // Sentry's fmt templates are String objects. Walking their keys would turn the message into "[object Object]".
  if (value instanceof String) return scrubString(value.toString());
  if (Array.isArray(value)) return value.map((item) => scrubValue(item));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (/password|secret|token(?!s)|authorization|cookie|api[_-]?key/i.test(key)) {
        out[key] = "[Filtered]";
      } else {
        out[key] = scrubValue(child);
      }
    }
    return out;
  }
  return value;
}
