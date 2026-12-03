import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { DistanceMatrixApi } from "../src/api/client.js";
import type { ApiConfig, ApiKeys } from "../src/config.js";
import type { LogEvent } from "../src/log.js";
import { buildServer } from "../src/tools/index.js";
import { FAST_HOST, type FakeApiOptions, fakeApi } from "./fake-api.js";

export const KEY = "test-secret-key-123";

const API_CONFIG: ApiConfig = {
  accurateBaseUrl: "https://accurate.test",
  fastBaseUrl: `https://${FAST_HOST}`,
  maxElements: 625,
  timeoutMs: 1_000,
  callDeadlineMs: 5_000,
  maxUrlLength: 6_000,
};

type ConnectOptions = FakeApiOptions & { keys?: ApiKeys; config?: Partial<ApiConfig> };

/** Connects an MCP client to a fresh server backed by the fake API; sleeps and log events are recorded. */
export async function connect(options: ConnectOptions = {}) {
  const fake = fakeApi(options);
  const sleeps: number[] = [];
  const api = new DistanceMatrixApi({ ...API_CONFIG, ...options.config }, fake.fetch, async (ms) => {
    sleeps.push(ms);
  });
  const logs: LogEvent[] = [];
  const keys = options.keys ?? { distance: KEY, geocoding: KEY };
  const handler = createMcpHandler(() => buildServer({ api, keys, log: (event) => logs.push(event) }));
  const client = new Client({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://mcp.test/mcp"), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }),
  );
  return { client, calls: fake.calls, userAgents: fake.userAgents, sleeps, logs, api };
}

export function textOf(result: { content?: unknown }): string {
  return (result.content as Array<{ text: string }>).map((block) => block.text).join("\n");
}

export const range = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
