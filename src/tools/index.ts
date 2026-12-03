import { McpServer } from "@modelcontextprotocol/server";
import type { DistanceMatrixApi } from "../api/client.js";
import { type ApiKeys, SERVER_NAME, VERSION } from "../config.js";
import { type LogEvent, logEvent } from "../log.js";
import { registerDistanceMatrix } from "./distance-matrix.js";
import { registerGeocode, registerReverseGeocode } from "./geocode.js";
import { createRunner, logHandshake } from "./run.js";
import { registerTravelTime } from "./travel-time.js";

/** Server-level guidance that clients put next to the tool list. */
export const INSTRUCTIONS =
  "Pick the tool by the number of trips, not by the travel mode: use travel_time for exactly one origin and " +
  "one destination, whether driving, walking or bicycling; use distance_matrix only for several origins or " +
  "several destinations. If an address cannot be resolved, call geocode and retry with coordinates.";

export interface ServerDeps {
  api: DistanceMatrixApi;
  keys: ApiKeys;
  log?: (event: LogEvent) => void;
  /** Client label used when the request carries no clientInfo (2025-era HTTP requests): the User-Agent. */
  clientHint?: string;
  /** Log an initialize event when the client finishes the 2025-era handshake (persistent connections only). */
  logInitialize?: boolean;
}

export function buildServer(deps: ServerDeps): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: VERSION },
    // The tool list never changes, so the server announces no list_changed notifications.
    { instructions: INSTRUCTIONS, capabilities: { tools: { listChanged: false } } },
  );
  const { api, keys, clientHint } = deps;
  const log = deps.log ?? logEvent;
  if (deps.logInitialize) logHandshake(server, log, keys.distance);

  const tools = { api, keys, run: createRunner(server, { api, log, clientHint }) };
  registerDistanceMatrix(server, tools);
  registerTravelTime(server, tools);
  registerGeocode(server, tools);
  registerReverseGeocode(server, tools);
  return server;
}
