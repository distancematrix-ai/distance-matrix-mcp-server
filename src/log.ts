import { createHash } from "node:crypto";
import { redact } from "./errors.js";

export type LogEvent =
  | {
      event: "tool_call";
      tool: string;
      client: string;
      key_id: string | null;
      elements: number;
      api_calls: number;
      duration_ms: number;
      status: string;
    }
  | { event: "initialize"; client: string; protocol_version: string | null; key_id: string | null };

/** Writes one JSON line to stderr. Events never contain addresses, coordinates or keys. */
export function logEvent(event: LogEvent): void {
  console.error(JSON.stringify({ ts: new Date().toISOString(), ...event }));
}

/** Writes one JSON line about a server error to stderr, with the given secrets redacted. */
export function logError(event: string, error: Error, secrets: Array<string | undefined> = []): void {
  console.error(JSON.stringify({ ts: new Date().toISOString(), event, ...errorLogFields(error, secrets) }));
}

/** Errors raised while parsing client input; their messages can quote that input. */
const INPUT_PARSE_ERRORS: Record<string, true> = { SyntaxError: true, ZodError: true };

/**
 * Fields for a server error log line. Messages of input-parsing errors are dropped, because they can
 * quote what the client sent (addresses, coordinates); other messages are redacted and shortened.
 */
export function errorLogFields(error: Error, secrets: Array<string | undefined>): { error: string; message?: string } {
  if (INPUT_PARSE_ERRORS[error.name]) return { error: error.name };
  return { error: error.name, message: redact(error.message, secrets).slice(0, 300) };
}

/** Short, non-reversible key identifier for log correlation. */
export function keyId(key: string | undefined): string | null {
  return key ? createHash("sha256").update(key).digest("hex").slice(0, 12) : null;
}

/** Formats `name/version` from an MCP Implementation object, or undefined when it has no name. */
export function formatClient(info: unknown): string | undefined {
  if (!info || typeof info !== "object" || !("name" in info) || typeof info.name !== "string") return undefined;
  const version = "version" in info && typeof info.version === "string" ? `/${info.version}` : "";
  return `${info.name}${version}`.slice(0, 120);
}
