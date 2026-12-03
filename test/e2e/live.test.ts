import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { loadApiConfig } from "../../src/config.js";
import { createHttpServer, type HttpServer } from "../../src/http/server.js";

// Live tests against the Distancematrix.ai API. They need DM_E2E_KEY (vitest.e2e.config.ts
// refuses to run without it) and the built server (`make test-e2e` builds it).
const KEY = process.env.DM_E2E_KEY ?? "";

type Pair = { status: string; distance_m?: number; duration_in_traffic_s?: number };

interface StdioSession {
  client: Client;
  /** Everything the server process has written to stderr so far. */
  stderr: () => string;
}

function textOf(result: { content?: unknown }): string {
  return (result.content as Array<{ text: string }>).map((block) => block.text).join("\n");
}

function pairsOf(result: { structuredContent?: unknown }): Pair[] {
  return (result.structuredContent as { pairs: Pair[] }).pairs;
}

async function connectStdio(key: string | undefined): Promise<StdioSession> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  delete env.DISTANCEMATRIX_API_KEY;
  delete env.DISTANCEMATRIX_GEOCODING_KEY;
  if (key !== undefined) env.DISTANCEMATRIX_API_KEY = key;
  const transport = new StdioClientTransport({ command: "node", args: ["dist/stdio.js"], env, stderr: "pipe" });
  let stderr = "";
  transport.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(transport);
  return { client, stderr: () => stderr };
}

/** Calls one tool on a fresh stdio server started with the given key, and stops the server. */
async function callOnce(key: string | undefined, name: string, args: Record<string, unknown>) {
  const { client } = await connectStdio(key);
  try {
    return await client.callTool({ name, arguments: args });
  } finally {
    await client.close();
  }
}

describe("stdio server against the live API", () => {
  let session: StdioSession | undefined;

  beforeAll(async () => {
    session = await connectStdio(KEY);
  });

  afterAll(async () => {
    await session?.client.close();
  });

  const client = () => session!.client;

  test("lists the four read-only, open-world tools with output schemas", async () => {
    // Act
    const { tools } = await client().listTools();

    // Assert
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "distance_matrix",
      "geocode",
      "reverse_geocode",
      "travel_time",
    ]);
    for (const tool of tools) {
      expect(tool.outputSchema).toBeDefined();
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true });
    }
  });

  test("distance_matrix returns every pair with live traffic for a departure now", async () => {
    // Act
    const result = await client().callTool({
      name: "distance_matrix",
      arguments: {
        origins: ["Haifa, Israel"],
        destinations: ["Acre, Israel", "Karmiel, Israel"],
        departure_time: "now",
      },
    });

    // Assert
    expect(result.isError).toBeFalsy();
    const pairs = pairsOf(result);
    expect(pairs).toHaveLength(2);
    for (const pair of pairs) {
      expect(pair.status).toBe("OK");
      expect(pair.distance_m).toBeGreaterThan(0);
      expect(pair.duration_in_traffic_s).toBeGreaterThan(0);
    }
    expect(textOf(result)).toContain("Powered by Distancematrix.ai");
  });

  test("distance_matrix with quality fast routes without live traffic", async () => {
    // Act
    const result = await client().callTool({
      name: "distance_matrix",
      arguments: { origins: ["Haifa, Israel"], destinations: ["Acre, Israel"], departure_time: "now", quality: "fast" },
    });

    // Assert
    expect(result.isError).toBeFalsy();
    const [pair] = pairsOf(result);
    expect(pair).toMatchObject({ status: "OK" });
    expect(pair!.distance_m).toBeGreaterThan(0);
    expect(pair!.duration_in_traffic_s).toBeUndefined();
  });

  test("travel_time walks a short route", async () => {
    // Act
    const result = await client().callTool({
      name: "travel_time",
      arguments: {
        origin: "Western Wall, Jerusalem, Israel",
        destination: "Church of the Holy Sepulchre, Jerusalem, Israel",
        mode: "walking",
      },
    });

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "OK" });
    const { distance_m } = result.structuredContent as Pair;
    expect(distance_m).toBeGreaterThan(100);
    expect(distance_m).toBeLessThan(3_000);
  });

  test("geocode places a known address at its coordinates", async () => {
    // Act
    const result = await client().callTool({
      name: "geocode",
      arguments: { address: "10 Downing Street, London, UK" },
    });

    // Assert
    expect(result.isError).toBeFalsy();
    const [hit] = (result.structuredContent as { results: Array<{ lat: number; lng: number }> }).results;
    expect(hit!.lat).toBeCloseTo(51.5034, 2);
    expect(hit!.lng).toBeCloseTo(-0.1276, 2);
  });

  test("reverse_geocode resolves coordinates to a place in the right city", async () => {
    // Act
    const result = await client().callTool({ name: "reverse_geocode", arguments: { lat: 51.5034, lng: -0.1276 } });

    // Assert
    expect(result.isError).toBeFalsy();
    const [hit] = (result.structuredContent as { results: Array<{ formatted_address: string }> }).results;
    expect(hit!.formatted_address).toContain("London");
  });

  test("geocode names an address that cannot be found", async () => {
    // Act
    const result = await client().callTool({ name: "geocode", arguments: { address: "zzqqxx nowhere 999" } });

    // Assert
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('No location found for "zzqqxx nowhere 999"');
  });

  test("the server log identifies the key only by its hash", async () => {
    // Act
    await client().callTool({ name: "geocode", arguments: { address: "Haifa, Israel" } });

    // Assert
    expect(session!.stderr()).toContain('"event":"tool_call"');
    expect(session!.stderr()).toMatch(/"key_id":"[0-9a-f]{12}"/);
    expect(session!.stderr().includes(KEY), "the key appears in the server log").toBe(false);
  });
});

describe("stdio server key handling against the live API", () => {
  test("a rejected key is reported with dashboard and pricing links", async () => {
    // Act
    const result = await callOnce("invalid-e2e-key", "geocode", { address: "Haifa, Israel" });

    // Assert
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("rejected the API key");
    expect(textOf(result)).toContain("utm_medium=invalid_key");
    expect(textOf(result)).toContain("/pricing");
  });

  test("a server without a key explains how to get one", async () => {
    // Act
    const result = await callOnce(undefined, "geocode", { address: "Haifa, Israel" });

    // Assert
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("utm_medium=no_key");
  });

  test("every link in the missing-key and rejected-key errors opens", async () => {
    // Arrange
    const texts: string[] = [];
    for (const key of [undefined, "invalid-e2e-key"]) {
      texts.push(textOf(await callOnce(key, "geocode", { address: "Haifa, Israel" })));
    }
    const links = [...new Set(texts.join("\n").match(/https:\/\/[^\s()"']+[^\s()"'.,]/g) ?? [])];

    // Act
    const statuses = await Promise.all(links.map(async (link) => [link, (await fetch(link)).status] as const));

    // Assert
    expect(links.length).toBeGreaterThanOrEqual(3);
    expect(statuses.filter(([, status]) => status >= 400)).toEqual([]);
  });
});

describe("remote server against the live API", () => {
  let http: HttpServer | undefined;
  let url: URL;

  beforeAll(async () => {
    http = createHttpServer(
      {
        host: "127.0.0.1",
        port: 0,
        allowedHosts: [],
        allowedOrigins: [],
        keyMaxConcurrent: 16,
        maxConcurrent: 256,
        shutdownDelayMs: 0,
        shutdownTimeoutMs: 1_000,
      },
      loadApiConfig(),
    );
    http.server.listen(0, "127.0.0.1");
    await once(http.server, "listening");
    url = new URL(`http://127.0.0.1:${(http.server.address() as AddressInfo).port}/mcp`);
  });

  afterAll(async () => {
    await http?.shutdown();
  });

  test.each([
    ["Authorization", `Bearer ${KEY}`],
    ["X-API-Key", KEY],
  ])("the key from the %s header reaches the API", async (header, value) => {
    // Arrange
    const client = new Client({ name: "e2e-http", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { [header]: value } } }));

    // Act
    let result;
    try {
      result = await client.callTool({
        name: "travel_time",
        arguments: { origin: "Haifa, Israel", destination: "Acre, Israel" },
      });
    } finally {
      await client.close();
    }

    // Assert
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "OK" });
  });
});
