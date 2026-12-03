import { CLIENT_INFO_META_KEY, type McpServer } from "@modelcontextprotocol/server";
import { type CallContext, type DistanceMatrixApi, createCallContext } from "../api/client.js";
import type { ApiKeys } from "../config.js";
import { POWERED_BY, SLOW_CODES, ToolError, missingKeyError, redact } from "../errors.js";
import { type LogEvent, formatClient, keyId } from "../log.js";

/** A successful answer: text for the model and the matching structuredContent. */
export interface ToolOutput {
  text: string;
  structured: Record<string, unknown>;
}

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

/** One tool call as a tool hands it to the runner. */
export interface ToolCall {
  tool: string;
  /** The SDK request: its envelope may name the client, its signal fires when the client cancels. */
  request: { envelope?: object; signal: AbortSignal };
  key: string | undefined;
  /** Elements the call asks for, logged even when the call fails. */
  elements: number;
  /** Retry advice for this tool. */
  slowHint: string;
  body: (key: string, call: CallContext) => Promise<ToolOutput>;
}

/** What every tool registration gets. */
export interface ToolContext {
  api: DistanceMatrixApi;
  keys: ApiKeys;
  run: (call: ToolCall) => Promise<ToolResult>;
}

interface RunnerDeps {
  api: DistanceMatrixApi;
  log: (event: LogEvent) => void;
  /** Client label for requests without clientInfo (2025-era HTTP requests): the User-Agent. */
  clientHint?: string;
}

export function createRunner(server: McpServer, deps: RunnerDeps): (call: ToolCall) => Promise<ToolResult> {
  return (call) => runTool(call, clientName(server, call.request.envelope, deps.clientHint), deps);
}

/**
 * Runs one tool call and logs it. Errors become an isError text answer with the key redacted;
 * every answer ends with the Powered by line, and structuredContent carries it as attribution.
 */
async function runTool(call: ToolCall, client: string, deps: RunnerDeps): Promise<ToolResult> {
  const started = Date.now();
  const context = createCallContext(deps.api.config, call.request.signal);
  let status = "OK";
  let text: string;
  let structuredContent: Record<string, unknown> | undefined;
  try {
    if (!call.key) throw missingKeyError();
    const output = await call.body(call.key, context);
    text = output.text;
    structuredContent = output.structured;
  } catch (error) {
    const known = error instanceof ToolError;
    status = known ? error.code : "INTERNAL_ERROR";
    text = known ? error.message : `Internal error in the Distancematrix.ai MCP server: ${String(error)}`;
    if (known && SLOW_CODES[error.code]) text += ` ${call.slowHint}`;
  } finally {
    deps.log({
      event: "tool_call",
      tool: call.tool,
      client,
      key_id: keyId(call.key),
      elements: call.elements,
      api_calls: context.usage.apiCalls,
      duration_ms: Date.now() - started,
      status,
    });
  }
  const content = [{ type: "text" as const, text: `${redact(text, [call.key])}\n\n${POWERED_BY}` }];
  return structuredContent
    ? { content, structuredContent: { ...structuredContent, attribution: POWERED_BY } }
    : { content, isError: true };
}

/** `name/version` from the request envelope or the handshake, else the User-Agent hint. */
function clientName(server: McpServer, envelope: object | undefined, clientHint: string | undefined): string {
  const fromEnvelope =
    envelope && CLIENT_INFO_META_KEY in envelope ? Reflect.get(envelope, CLIENT_INFO_META_KEY) : undefined;
  return (
    formatClient(fromEnvelope ?? server.server.getClientVersion()) ??
    (clientHint ? `ua:${clientHint.slice(0, 80)}` : "unknown")
  );
}

/** Logs an initialize event when a client finishes the 2025-era handshake. */
export function logHandshake(server: McpServer, log: (event: LogEvent) => void, key: string | undefined): void {
  server.server.oninitialized = () =>
    log({
      event: "initialize",
      client: formatClient(server.server.getClientVersion()) ?? "unknown",
      protocol_version: null,
      key_id: keyId(key),
    });
}
