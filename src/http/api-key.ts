import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";

/** Reads the caller's Distancematrix.ai key from `Authorization: Bearer` or `X-API-Key`. */
export function extractApiKey(req: IncomingMessage): string | undefined {
  const bearer = /^Bearer\s+(.+)$/i.exec(header(req, "authorization") ?? "")?.[1]?.trim();
  return bearer || header(req, "x-api-key");
}

/** Identifies a key in the concurrency limits without keeping the key itself. */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}
