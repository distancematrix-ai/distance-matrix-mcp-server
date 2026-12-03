import { once } from "node:events";
import { type Server, createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { type McpHttpHandler, createMcpHandler } from "@modelcontextprotocol/server";
import { DistanceMatrixApi } from "../api/client.js";
import type { ApiConfig, HttpConfig } from "../config.js";
import { logError } from "../log.js";
import { buildServer } from "../tools/index.js";
import { sendJsonRpcError } from "./json-rpc.js";
import { type Routes, createRoutes, route } from "./routes.js";

/** Keep-alive timeout for idle connections. */
const KEEP_ALIVE_TIMEOUT_MS = 65_000;
/** Time to receive a whole request, and its headers; a slow body must not hold a connection for minutes. */
const REQUEST_TIMEOUT_MS = 15_000;
const HEADERS_TIMEOUT_MS = 10_000;

export interface HttpServer {
  server: Server;
  handler: McpHttpHandler;
  /** Answers 503 on `/healthz` for the shutdown delay, then stops accepting connections and drains. */
  shutdown: () => Promise<void>;
}

/** Starts listening; rejects when the address cannot be bound (EADDRINUSE, EADDRNOTAVAIL, EACCES). */
export async function listen(server: Server, port: number, host: string): Promise<void> {
  // `once` rejects if the server emits "error" before "listening".
  const listening = once(server, "listening");
  server.listen(port, host);
  await listening;
}

export function createHttpServer(config: HttpConfig, apiConfig: ApiConfig, fetchImpl?: typeof fetch): HttpServer {
  const handler = createMcp(new DistanceMatrixApi(apiConfig, fetchImpl));
  const routes = createRoutes(config, handler);
  const server = createNodeServer(routes);
  let stopping: Promise<void> | undefined;
  // A second signal waits for the same drain instead of letting the process exit mid-way.
  const shutdown = (): Promise<void> => (stopping ??= drain(server, routes, handler, config));
  return { server, handler, shutdown };
}

/** Builds a fresh MCP server per request, with the caller's key for both APIs. */
function createMcp(api: DistanceMatrixApi): McpHttpHandler {
  return createMcpHandler(
    ({ authInfo, requestInfo }) =>
      buildServer({
        api,
        keys: { distance: authInfo?.token, geocoding: authInfo?.token },
        clientHint: requestInfo?.headers.get("user-agent") ?? undefined,
      }),
    { onerror: (error) => logError("mcp_error", error) },
  );
}

function createNodeServer(routes: Routes): Server {
  const server = createServer(
    {
      // Check request timeouts every second instead of Node's default 30 s.
      requestTimeout: REQUEST_TIMEOUT_MS,
      headersTimeout: HEADERS_TIMEOUT_MS,
      connectionsCheckingInterval: 1_000,
    },
    (req, res) => {
      route(routes, req, res).catch((error: unknown) => {
        logError("http_error", error instanceof Error ? error : new Error(String(error)));
        if (!res.headersSent) sendJsonRpcError(res, 500, -32603, "Internal server error.");
        else res.end();
      });
    },
  );
  // Both timeouts above count from the start of a request, so they do not cut idle keep-alive
  // connections between requests.
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  server.on("error", (error) => logError("http_error", error));
  return server;
}

async function drain(server: Server, routes: Routes, handler: McpHttpHandler, config: HttpConfig): Promise<void> {
  routes.shuttingDown = true;
  // Keep serving while the proxy sees /healthz fail and stops sending new requests here.
  await delay(config.shutdownDelayMs, undefined, { ref: false });
  const drained = once(server, "close");
  server.close();
  server.closeIdleConnections();
  const deadline = delay(config.shutdownTimeoutMs, undefined, { ref: false });
  await Promise.race([routes.inFlight.idle(), deadline]);
  // Finished requests leave their connections open for the keep-alive timeout, which is longer than the
  // shutdown timeout; close them now. Whatever is still open at the deadline is cut.
  server.closeIdleConnections();
  await Promise.race([drained, deadline]);
  server.closeAllConnections();
  await handler.close();
}
