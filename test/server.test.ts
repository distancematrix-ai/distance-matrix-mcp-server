import { expect, test } from "vitest";
import { loadEnvKeys } from "../src/config.js";
import { POWERED_BY } from "../src/errors.js";
import { KEY, connect, textOf } from "./helpers.js";

test("an HTTP 414 from the API becomes a permanent error, not a try-later one", async () => {
  // Arrange
  const { client } = await connect({ maxUrlLength: 10 });

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("too long");
  expect(textOf(result)).not.toMatch(/try again/i);
});

test("a tool called without a key explains how to get one and does not call the API", async () => {
  // Arrange
  const { client, calls } = await connect({ keys: {} });

  // Act
  const result = await client.callTool({ name: "geocode", arguments: { address: "Haifa" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("utm_medium=no_key");
  expect(calls).toHaveLength(0);
});

test("a rejected key gets dashboard, signup and pricing links, and the key is redacted from output and logs", async () => {
  // Arrange
  const { client, logs } = await connect({ deniedMessage: `Key ${KEY} is invalid, or its limit exceeded.` });

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("utm_medium=invalid_key");
  expect(textOf(result)).toContain("utm_medium=no_key");
  expect(textOf(result)).toContain("/pricing");
  expect(textOf(result)).not.toContain(KEY);
  expect(JSON.stringify(logs)).not.toContain(KEY);
});

test.each(["he", "he-IL"])("the Hebrew language code %s is sent to the API as iw", async (language) => {
  // Arrange
  const { client, calls } = await connect();

  // Act
  await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1", language } });

  // Assert
  expect(calls[0]!.searchParams.get("language")).toBe("iw");
});

test("an HTTP 429 is retried once after a backoff and then succeeds", async () => {
  // Arrange
  const { client, calls, sleeps } = await connect({ leadingStatuses: [429] });

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(result.isError).toBeFalsy();
  expect(calls).toHaveLength(2);
  expect(sleeps).toEqual([1_000]);
});

const GEOCODE_HIT = {
  result: [{ formatted_address: "Street 1", geometry: { location: { lat: 1, lng: 2 } } }],
  status: "OK",
};

test("routing and geocoding requests each use their own key", async () => {
  // Arrange
  const { client, calls } = await connect({
    keys: { distance: "matrix-key", geocoding: "geo-key" },
    geocode: GEOCODE_HIT,
  });

  // Act
  await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });
  await client.callTool({ name: "geocode", arguments: { address: "Street 1" } });
  await client.callTool({ name: "reverse_geocode", arguments: { lat: 1, lng: 2 } });

  // Assert
  expect(calls.map((url) => url.searchParams.get("key"))).toEqual(["matrix-key", "geo-key", "geo-key"]);
});

test("without a separate geocoding key, geocoding uses the main key", async () => {
  // Arrange
  const keys = loadEnvKeys({ DISTANCEMATRIX_API_KEY: "main-key" });
  const { client, calls } = await connect({ keys, geocode: GEOCODE_HIT });

  // Act
  await client.callTool({ name: "geocode", arguments: { address: "Street 1" } });

  // Assert
  expect(calls[0]!.searchParams.get("key")).toBe("main-key");
});

test("an HTTP 429 waits as long as Retry-After asks, but no longer than 5 s", async () => {
  // Arrange
  const { client, sleeps } = await connect({ leadingStatuses: [429], retryAfter: "30" });

  // Act
  await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(sleeps).toEqual([5_000]);
});

test.each(["html-502", "network", "wrong-shape", "wrong-size"] as const)(
  "a broken upstream (%s) becomes a try-again error without the key",
  async (failure) => {
    // Arrange
    const { client } = await connect({ failure });

    // Act
    const result = await client.callTool({
      name: "distance_matrix",
      arguments: { origins: ["o1"], destinations: ["d1", "d2"] },
    });

    // Assert
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("The request to Distancematrix.ai did not succeed");
    expect(textOf(result)).toContain("Try again in a minute.");
    expect(textOf(result)).not.toContain(KEY);
  },
);

test("a second HTTP 429 becomes a try-later error", async () => {
  // Arrange
  const { client, calls } = await connect({ leadingStatuses: [429, 429] });

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("try again later");
  expect(calls).toHaveLength(2);
});

test.each([
  ["distance_matrix", { origins: ["o1"], destinations: ["d1"] }, 'Try again with quality: "fast"'],
  ["travel_time", { origin: "o1", destination: "d1" }, "Try again later."],
])("an API timeout in %s comes with retry advice for that tool", async (tool, args, expected) => {
  // Arrange
  const { client } = await connect({ delayMs: 1_000, config: { timeoutMs: 50 } });

  // Act
  const result = await client.callTool({ name: tool, arguments: args });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("timed out after");
  expect(textOf(result)).toContain(expected);
});

test("an API timeout in travel_time does not suggest another tool", async () => {
  // Arrange
  const { client } = await connect({ delayMs: 1_000, config: { timeoutMs: 50 } });

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(textOf(result)).not.toContain("distance_matrix");
});

test("a call that runs out of its time budget stops instead of waiting for the API", async () => {
  // Arrange
  const { client } = await connect({ delayMs: 1_000, config: { callDeadlineMs: 100 } });
  const started = Date.now();

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1"], destinations: ["d1"] },
  });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("did not finish within");
  expect(Date.now() - started).toBeLessThan(900);
});

test("every tool is read-only and open-world and has an output schema", async () => {
  // Arrange
  const { client } = await connect();

  // Act
  const { tools } = await client.listTools();

  // Assert
  for (const tool of tools) {
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true });
    expect(tool.outputSchema).toBeDefined();
  }
});

test("the server tells clients to pick travel_time for any single trip", async () => {
  // Arrange
  const { client } = await connect();

  // Act
  const instructions = client.getInstructions();

  // Assert
  expect(instructions).toContain("travel_time for exactly one origin and one destination");
  expect(instructions).toContain("distance_matrix only for several origins or several destinations");
});

test("requests to the API identify the MCP server in the User-Agent", async () => {
  // Arrange
  const { client, userAgents } = await connect();

  // Act
  await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d1" } });

  // Assert
  expect(userAgents[0]).toMatch(/^distancematrix-mcp\/\d+\.\d+\.\d+/);
});

test.each([
  ["distance_matrix", { origins: ["o1"], destinations: ["d1"] }],
  ["travel_time", { origin: "o1", destination: "d1" }],
  ["geocode", { address: "Street 1" }],
  ["reverse_geocode", { lat: 1, lng: 2 }],
])("%s answers carry the Powered by line in the text and in structuredContent", async (tool, args) => {
  // Arrange
  const { client } = await connect({
    geocode: { result: [{ formatted_address: "Street 1", geometry: { location: { lat: 1, lng: 2 } } }], status: "OK" },
  });

  // Act
  const result = await client.callTool({ name: tool, arguments: args });

  // Assert
  expect(result.isError).toBeFalsy();
  expect(textOf(result).endsWith(POWERED_BY)).toBe(true);
  expect((result.structuredContent as { attribution: string }).attribution).toBe(POWERED_BY);
});

test("a language the API does not support comes back as a fixable invalid request", async () => {
  // Arrange
  const { client } = await connect();

  // Act
  const result = await client.callTool({
    name: "travel_time",
    arguments: { origin: "o1", destination: "d1", language: "xx" },
  });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("Language 'xx' is not supported");
  expect(textOf(result)).toContain("Fix the parameters");
});
