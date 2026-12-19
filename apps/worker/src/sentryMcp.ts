import { createTool } from "@mastra/core/tools";
import { MCPClient } from "@mastra/mcp";
import { z } from "zod";
import { redact } from "./redact";

export type ToolCall = { name: string; detail: string; ok: boolean; ms: number };

const MAX_RESULT = 6000;
const query = z.string().describe("A gremlin filter such as gremlin_id:G02, or an empty string for everything in the raid. Plain words rarely match. The raid filter is added for you.");

// Only these Sentry MCP tools are reachable, and all of them only read. The server offers many more.
const READ_ONLY = {
  search_issues: { about: "Search this raid's Sentry issues.", input: z.object({ query }), scoped: true },
  search_errors: { about: "Search this raid's error events.", input: z.object({ query }), scoped: true },
  search_logs: { about: "Search this raid's logs. Example: severity:error", input: z.object({ query }), scoped: true },
  search_traces: { about: "List this raid's slowest spans, in milliseconds. Example: gremlin_id:G02", input: z.object({ query }), scoped: true, extra: { sort: "-span.duration", limit: 10 } },
  get_issue_details: { about: "Read one issue, with its stack trace and Seer root cause.", input: z.object({ issueId: z.string().describe("Short ID, such as GREMLIN-WORKER-16") }) },
  get_trace_details: { about: "Read one trace's span breakdown.", input: z.object({ traceId: z.string().describe("32-character trace ID") }) },
  find_metric_monitors: { about: "List the metric monitors that exist in Sentry. Use it to check whether a blind spot has a monitor.", input: z.object({}) },
} as const;

type Remote = { execute?: (input: unknown, context: unknown) => Promise<unknown> };

function readResult(result: unknown): { text: string; failed: boolean } {
  const body = result as { isError?: boolean; error?: unknown; content?: Array<{ text?: string }> } | undefined;
  const text = body?.content?.map((part) => part.text ?? "").join("\n") || JSON.stringify(result ?? null);
  return { text, failed: Boolean(body?.isError || body?.error) };
}

// SENTRY:F26-sentry-mcp
// Connects to Sentry's hosted MCP server. `calls` fills up only when the model really calls a tool.
export async function connectSentryMcp(raidId: string) {
  const client = new MCPClient({
    id: `copilot-${raidId}-${Date.now()}`,
    timeout: 20_000,
    servers: {
      sentry: {
        url: new URL("https://mcp.sentry.dev/mcp?skills=inspect"),
        requestInit: { headers: { Authorization: `Sentry-Bearer ${process.env.SENTRY_ACCESS_TOKEN}` } },
      },
    },
  });
  const calls: ToolCall[] = [];
  try {
    const remote = (await client.listTools()) as unknown as Record<string, Remote>;
    const tools: Record<string, unknown> = {};
    for (const [name, spec] of Object.entries(READ_ONLY)) {
      const target = remote[`sentry_${name}`];
      if (!target?.execute) continue;
      tools[`sentry_${name}`] = createTool({
        id: `sentry_${name}`,
        description: spec.about,
        inputSchema: spec.input as z.ZodObject<z.ZodRawShape>,
        execute: async (input, context) => {
          const asked = input as Record<string, string>;
          const args: Record<string, unknown> = { ...asked, ...("extra" in spec ? spec.extra : {}), organizationSlug: process.env.SENTRY_ORG || "anhad-beri" };
          if ("scoped" in spec) {
            const rest = (asked.query ?? "").replace(/\braid_id:\S+/g, "").replace(/\b(?:OR|AND)\b|[()]/g, " ").replace(/\s+/g, " ").trim();
            args.query = `raid_id:${raidId}${rest ? ` ${rest}` : ""}`;
          }
          const call: ToolCall = {
            name,
            detail: redact(String(args.query ?? asked.issueId ?? asked.traceId ?? "")).slice(0, 160),
            ok: false,
            ms: 0,
          };
          calls.push(call);
          const started = Date.now();
          try {
            const { text, failed } = readResult(await target.execute?.(args, context));
            call.ok = !failed;
            return { result: redact(text).slice(0, MAX_RESULT) };
          } catch (error) {
            return { error: redact(error instanceof Error ? error.message : "The tool call failed").slice(0, 400) };
          } finally {
            call.ms = Date.now() - started;
          }
        },
      });
    }
    if (!Object.keys(tools).length) throw new Error("the server offered none of the expected tools");
    return { tools, calls, close: () => client.disconnect().catch(() => undefined) };
  } catch (error) {
    await client.disconnect().catch(() => undefined);
    throw error;
  }
}
