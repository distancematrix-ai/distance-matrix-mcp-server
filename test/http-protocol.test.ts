import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, expect, test, vi } from "vitest";
import { errorLogFields } from "../src/log.js";
import { KEY, cleanUp, initializeBody, postInitialize, postToolCall, start } from "./http-helpers.js";

afterEach(cleanUp);

test("the key from the Authorization header reaches the API and tools work end to end", async () => {
  // Arrange
  const { base, calls } = await start();
  const client = new Client({ name: "e2e", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${KEY}` } },
    }),
  );

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d2" } });
  await client.close();

  // Assert
  expect(result.isError).toBeFalsy();
  expect(calls[0]!.searchParams.get("key")).toBe(KEY);
});

test("a request from a foreign browser origin is refused", async () => {
  // Arrange
  const { base, calls } = await start();

  // Act
  const response = await postInitialize(base, { Origin: "https://evil.example", "X-API-Key": KEY });

  // Assert
  expect(response.status).toBe(403);
  expect(calls).toHaveLength(0);
});

test("a remote request without a key never falls back to a key from the server's environment", async () => {
  // Arrange
  vi.stubEnv("DISTANCEMATRIX_API_KEY", "server-own-key");
  vi.stubEnv("DISTANCEMATRIX_GEOCODING_KEY", "server-own-key");
  const { base, calls } = await start();

  // Act
  const response = await postToolCall(base);
  const data = (await response.text()).split("\n").find((line) => line.startsWith("data: "));
  const { result } = JSON.parse(data!.slice("data: ".length));
  vi.unstubAllEnvs();

  // Assert
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toContain("No Distancematrix.ai API key was provided");
  expect(calls).toHaveLength(0);
});

test("the server opens no server-to-client streams", async () => {
  // Arrange
  const { base } = await start();

  // Act
  const get = await fetch(`${base}/mcp`, { headers: { Accept: "text/event-stream" } });
  const listen = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 7,
      method: "subscriptions/listen",
      params: { notifications: { toolsListChanged: true } },
    }),
  });

  // Assert
  expect(get.status).toBe(405);
  expect(await listen.json()).toMatchObject({ id: 7, error: { code: -32601 } });
});

test("the server does not announce tool list changes", async () => {
  // Arrange
  const { base } = await start();
  const client = new Client({ name: "caps", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });

  // Act
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  const capabilities = client.getServerCapabilities();
  await client.close();

  // Assert
  expect(capabilities?.tools).toBeDefined();
  expect(capabilities?.tools?.listChanged).toBeFalsy();
});

test.each([
  ["SyntaxError", "Unexpected token in JSON at position 3: 'Dizengoff 50'"],
  ["ZodError", 'invalid input "Dizengoff 50"'],
])("a %s log line carries no client input", (name, message) => {
  // Arrange
  const error = Object.assign(new Error(message), { name });

  // Act
  const fields = errorLogFields(error, []);

  // Assert
  expect(JSON.stringify(fields)).not.toContain("Dizengoff");
});

test("an initialize with an arbitrary protocol version logs no client-chosen text in its place", async () => {
  // Arrange
  const { base } = await start();
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
  const body = JSON.parse(initializeBody);
  body.params.protocolVersion = `Dizengoff 50 ${"Z".repeat(10_000)}`;

  // Act
  await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify(body),
  });

  // Assert
  const line = stderr.mock.calls.map((args) => String(args[0])).find((entry) => entry.includes('"event":"initialize"'));
  expect(JSON.parse(line!)).toMatchObject({ protocol_version: null });
  expect(line).not.toContain("Dizengoff");
});

test("error log lines carry a timestamp", async () => {
  // Arrange
  const { base } = await start();
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  // Act
  await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: initializeBody });

  // Assert
  const errors = stderr.mock.calls
    .map((args) => JSON.parse(String(args[0])))
    .filter((entry) => entry.event === "mcp_error");
  expect(errors.length).toBeGreaterThan(0);
  for (const entry of errors) expect(Date.parse(entry.ts)).not.toBeNaN();
});

test("a 2025-era initialize is logged with its clientInfo and key id but not the key", async () => {
  // Arrange
  const { base } = await start();
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

  // Act
  await postInitialize(base, { "X-API-Key": KEY });

  // Assert
  const lines = stderr.mock.calls.map((args) => String(args[0]));
  const initialize = lines.map((line) => JSON.parse(line)).find((entry) => entry.event === "initialize");
  expect(initialize).toMatchObject({ client: "probe/9.9", protocol_version: "2025-06-18" });
  expect(initialize.key_id).toMatch(/^[0-9a-f]{12}$/);
  expect(lines.join("\n")).not.toContain(KEY);
});
