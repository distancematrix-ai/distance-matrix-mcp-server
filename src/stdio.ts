#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { DistanceMatrixApi } from "./api/client.js";
import { type ApiConfig, VERSION, loadApiConfig, loadEnvKeys } from "./config.js";
import { logError } from "./log.js";
import { buildServer } from "./tools/index.js";

const keys = loadEnvKeys();
let apiConfig: ApiConfig;
try {
  apiConfig = loadApiConfig();
} catch (error) {
  console.error(`distancematrix-mcp: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const api = new DistanceMatrixApi(apiConfig);

const handle = serveStdio(() => buildServer({ api, keys, logInitialize: true }), {
  onerror: (error) => logError("server_error", error, [keys.distance, keys.geocoding]),
});

console.error(
  `distancematrix-mcp ${VERSION} listening on stdio` +
    (keys.distance
      ? ""
      : keys.geocoding
        ? " (DISTANCEMATRIX_API_KEY is not set: distance_matrix and travel_time will answer with setup instructions)"
        : " (no API key is set: every tool will answer with setup instructions)"),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void handle.close().finally(() => process.exit(0));
  });
}
