import { request as httpRequest } from "node:http";
import { connect as tcpConnect } from "node:net";
import type { AddressInfo } from "node:net";
import { vi } from "vitest";
import type { ApiConfig, HttpConfig } from "../src/config.js";
import { createHttpServer } from "../src/http/server.js";
import { type FakeApiOptions, fakeApi } from "./fake-api.js";

export const KEY = "http-secret-key-456";

export const API_CONFIG: ApiConfig = {
  accurateBaseUrl: "https://accurate.test",
  fastBaseUrl: "https://fast.test",
  maxElements: 100,
  timeoutMs: 1_000,
  callDeadlineMs: 5_000,
  maxUrlLength: 6_000,
};

export const HTTP_CONFIG: HttpConfig = {
  host: "127.0.0.1",
  port: 0,
  allowedHosts: [],
  allowedOrigins: [],
  keyMaxConcurrent: 16,
  maxConcurrent: 256,
  shutdownDelayMs: 0,
  shutdownTimeoutMs: 1_000,
};

const running: Array<() => Promise<void>> = [];

/** Restores mocks and shuts down every server `start` started; each test file runs it in `afterEach`. */
export async function cleanUp(): Promise<void> {
  vi.restoreAllMocks();
  await Promise.all(running.splice(0).map((stop) => stop()));
}

export async function start(config: Partial<HttpConfig> = {}, api: FakeApiOptions = {}) {
  const fake = fakeApi(api);
  const http = createHttpServer({ ...HTTP_CONFIG, ...config }, API_CONFIG, fake.fetch);
  http.server.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => http.server.once("listening", resolve));
  running.push(http.shutdown);
  const { port } = http.server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, port, calls: fake.calls, http };
}

export function rawRequest(port: number, request: string): Promise<string> {
  const socket = tcpConnect(port, "127.0.0.1");
  socket.write(request);
  const chunks: Buffer[] = [];
  socket.on("data", (chunk: Buffer) => chunks.push(chunk));
  return new Promise((resolve) => socket.on("close", () => resolve(Buffer.concat(chunks).toString())));
}

/** POSTs a chunked body of `kb` KB to /mcp, or an endless one; resolves with the status or how the socket ended. */
export function postChunked(port: number, kb: number | "endless"): Promise<string> {
  return new Promise((resolve) => {
    const started = Date.now();
    let status: number | undefined;
    const req = httpRequest(
      {
        port,
        method: "POST",
        path: "/mcp",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "Transfer-Encoding": "chunked",
        },
      },
      (res) => {
        status = res.statusCode;
        res.resume();
        if (kb !== "endless") res.on("end", () => resolve(`status ${status}`));
      },
    );
    const chunk = Buffer.alloc(16 * 1024, "x");
    if (kb === "endless") {
      req.on("close", () => resolve(`status ${status}, closed after ${Date.now() - started} ms`));
      req.on("error", () => {});
      const flood = (): void => {
        while (!req.destroyed) {
          if (!req.write(chunk)) {
            req.once("drain", flood);
            return;
          }
        }
      };
      flood();
      return;
    }
    req.on("error", (error: NodeJS.ErrnoException) => resolve(`error ${error.code}`));
    let sent = 0;
    const pump = (): void => {
      while (sent < kb / 16) {
        sent++;
        if (!req.write(chunk)) {
          req.once("drain", pump);
          return;
        }
      }
      req.end();
    };
    pump();
  });
}

export const initializeBody = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "probe", version: "9.9" } },
});

export function postInitialize(base: string, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: initializeBody,
  });
}

/** A 2025-era stateless tools/call request, as a single message. */
export function postToolCall(base: string, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "travel_time", arguments: { origin: "o1", destination: "d1" } },
    }),
  });
}
