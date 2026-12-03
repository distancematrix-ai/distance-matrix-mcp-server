#!/usr/bin/env node
import { type ApiConfig, type HttpConfig, VERSION, loadApiConfig, loadHttpConfig } from "./config.js";
import { createHttpServer, listen } from "./http/server.js";

let config: HttpConfig;
let apiConfig: ApiConfig;
try {
  config = loadHttpConfig();
  apiConfig = loadApiConfig();
} catch (error) {
  console.error(`distancematrix-mcp: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const { server, shutdown } = createHttpServer(config, apiConfig);

try {
  await listen(server, config.port, config.host);
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`distancematrix-mcp: cannot listen on ${config.host}:${config.port}: ${reason}`);
  process.exit(1);
}
console.error(`distancematrix-mcp ${VERSION} listening on http://${config.host}:${config.port}/mcp`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown().finally(() => process.exit(0));
  });
}
