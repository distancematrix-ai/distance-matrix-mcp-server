import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type NodeMcpRequestHandler,
  hostHeaderValidation,
  localhostHostValidation,
  originValidation,
  toNodeHandler,
} from "@modelcontextprotocol/node";
import type { AuthInfo, McpHttpHandler } from "@modelcontextprotocol/server";
import type { HttpConfig } from "../config.js";
import { logError } from "../log.js";
import { extractApiKey, hashApiKey } from "./api-key.js";
import { readJsonBody } from "./body.js";
import { INDEX_HTML } from "./index-page.js";
import { logInitialize } from "./initialize-log.js";
import { requestId, sendJsonRpcError } from "./json-rpc.js";
import { InFlight } from "./limits.js";

/** Answers the request itself and returns false when the request must go no further. */
type Check = (req: IncomingMessage, res: ServerResponse) => boolean;

/** Everything `route` needs, built once per server. */
export interface Routes {
  mcp: NodeMcpRequestHandler;
  validateHost: Check;
  validateOrigin: Check;
  inFlight: InFlight;
  /** Set when shutdown starts; `/healthz` then answers 503. */
  shuttingDown: boolean;
}

export function createRoutes(config: HttpConfig, handler: McpHttpHandler): Routes {
  const mcp = toNodeHandler(handler, { onerror: (error) => logError("http_error", error) });
  // loadHttpConfig requires DM_ALLOWED_HOSTS on a public bind, so a server without them is on loopback.
  const validateHost =
    config.allowedHosts.length > 0 ? hostHeaderValidation(config.allowedHosts) : localhostHostValidation();
  const validateOrigin = originValidation(
    config.allowedOrigins.length > 0 ? config.allowedOrigins : ["localhost", "127.0.0.1", "[::1]"],
  );
  return {
    mcp,
    validateHost,
    validateOrigin,
    inFlight: new InFlight(config.maxConcurrent, config.keyMaxConcurrent),
    shuttingDown: false,
  };
}

/** Runs the checks in this order; each one may answer the request and end it. */
export async function route(routes: Routes, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = (req.url ?? "/").split("?", 1)[0];
  if (serveHealth(routes, req, res, path)) return;
  if (!routes.validateHost(req, res)) return;
  if (serveIndex(req, res, path)) return;
  if (path !== "/mcp") {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    return;
  }
  if (!routes.validateOrigin(req, res)) return;

  const key = extractApiKey(req);
  const keyHash = key ? hashApiKey(key) : undefined;
  if (!isPost(req, res)) return;
  const message = await readJsonBody(req, res);
  if (!message || !isSupported(message.body, res)) return;
  if (!takeSlot(routes.inFlight, keyHash, req, res)) return;

  logInitialize(message.body, key);
  const auth: AuthInfo | undefined = key ? { token: key, clientId: "api-key", scopes: [] } : undefined;
  await routes.mcp(Object.assign(req, { auth }), res, message.body);
}

function serveHealth(routes: Routes, req: IncomingMessage, res: ServerResponse, path: string | undefined): boolean {
  if ((req.method !== "GET" && req.method !== "HEAD") || path !== "/healthz") return false;
  const stopping = routes.shuttingDown;
  res.writeHead(stopping ? 503 : 200, { "Content-Type": "text/plain" }).end(stopping ? "stopping" : "ok");
  return true;
}

function serveIndex(req: IncomingMessage, res: ServerResponse, path: string | undefined): boolean {
  if (req.method !== "GET" || path !== "/") return false;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(INDEX_HTML);
  return true;
}

/**
 * The server sends no notifications (its tool list never changes), so it opens no server-to-client
 * streams: no 2025-era GET stream, no subscriptions/listen.
 */
function isPost(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.method === "POST") return true;
  res.writeHead(405, { Allow: "POST", "Content-Type": "text/plain" }).end("Method not allowed");
  return false;
}

/**
 * Refuses JSON-RPC batches: one JSON-RPC message per HTTP request.
 */
function isSupported(body: unknown, res: ServerResponse): boolean {
  if (Array.isArray(body)) {
    sendJsonRpcError(
      res,
      400,
      -32600,
      "Invalid request: JSON-RPC batches are not supported; send one message per request.",
    );
    return false;
  }
  if (body && typeof body === "object" && "method" in body && body.method === "subscriptions/listen") {
    sendJsonRpcError(res, 200, -32601, "Method not found: this server sends no notifications.", {}, requestId(body));
    return false;
  }
  return true;
}

function takeSlot(inFlight: InFlight, keyHash: string | undefined, req: IncomingMessage, res: ServerResponse): boolean {
  const busy = inFlight.acquire(keyHash);
  if (busy === "server") {
    sendJsonRpcError(res, 503, -32000, "The MCP server is busy; retry in a moment.", { "Retry-After": "1" });
    return false;
  }
  if (busy === "key") {
    sendJsonRpcError(res, 429, -32000, "Too many requests with this API key in progress; retry in a moment.", {
      "Retry-After": "1",
    });
    return false;
  }
  releaseOnceDone(req, res, () => inFlight.release(keyHash));
  return true;
}

/**
 * Releases the slot once, when the response is done (the connection is then idle, so shutdown can close
 * it) or the connection drops. A pipelined response still queued when its connection drops never emits
 * "close" on Node 22, hence the socket fallback.
 */
function releaseOnceDone(req: IncomingMessage, res: ServerResponse, releaseSlot: () => void): void {
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    req.socket.off("close", release);
    releaseSlot();
  };
  res.once("close", release);
  req.socket.once("close", release);
}
