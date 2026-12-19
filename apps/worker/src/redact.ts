// The Copilot answers on a public page, so visitor and account details never reach the model.
export function redact(text: string): string {
  return text
    .replace(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    .replace(/\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b/gi, "[ip]");
}
