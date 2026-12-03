import { formatClient, keyId, logEvent } from "../log.js";

/**
 * Logs clientInfo of a 2025-era `initialize` request, which later stateless requests no longer
 * carry. Batches never get here: they are refused before.
 */
export function logInitialize(body: unknown, key: string | undefined): void {
  if (!body || typeof body !== "object") return;
  if (!("method" in body) || body.method !== "initialize") return;
  const params = "params" in body && body.params && typeof body.params === "object" ? body.params : {};
  // A protocol revision is a date; anything else is not logged, so a client cannot write arbitrary text into the log.
  const version = "protocolVersion" in params ? params.protocolVersion : undefined;
  const protocol = typeof version === "string" && /^\d{4}-\d{2}-\d{2}$/.test(version) ? version : null;
  logEvent({
    event: "initialize",
    client: formatClient("clientInfo" in params ? params.clientInfo : undefined) ?? "unknown",
    protocol_version: protocol,
    key_id: keyId(key),
  });
}
