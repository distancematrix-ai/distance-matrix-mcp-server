import { afterEach, expect, test, vi } from "vitest";
import { KEY, cleanUp, initializeBody, postChunked, start } from "./http-helpers.js";

afterEach(cleanUp);

test("a request body above the size limit is refused and the server keeps serving", async () => {
  // Arrange
  const { base } = await start();

  // Act
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ padding: "x".repeat(65 * 1024) }),
  });
  const health = await fetch(`${base}/healthz`);

  // Assert
  expect(response.status).toBe(413);
  expect(health.status).toBe(200);
});

test("a request body just under the size limit is served", async () => {
  // Arrange
  const { base } = await start();
  const call = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "travel_time", arguments: { origin: "o1", destination: "d1" }, _meta: { pad: "" } },
  };
  call.params._meta.pad = "x".repeat(64 * 1024 - JSON.stringify(call).length - 16);

  // Act
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      "X-API-Key": KEY,
    },
    body: JSON.stringify(call),
  });

  // Assert
  expect(response.status).toBe(200);
});

test("a chunked request body above the size limit gets a 413 the client can read", async () => {
  // Arrange
  const { port } = await start();

  // Act
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await postChunked(port, 640));

  // Assert
  expect(results).toEqual(Array(5).fill("status 413"));
});

test("a client that keeps streaming past the size limit is cut off", async () => {
  // Arrange
  const { port } = await start();

  // Act
  const result = await postChunked(port, "endless");

  // Assert: a client that floods past the discard allowance may be cut before it reads the 413.
  expect(result).toMatch(/closed after \d+ ms$/);
});

test("a JSON-RPC batch is refused before any tool runs or any initialize is logged", async () => {
  // Arrange
  const { base, calls } = await start();
  const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
  const call = (id: number) => ({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name: "travel_time", arguments: { origin: "o1", destination: "d1" } },
  });

  // Act
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      "X-API-Key": KEY,
    },
    body: JSON.stringify([JSON.parse(initializeBody), call(2), call(3)]),
  });

  // Assert
  expect(response.status).toBe(400);
  expect((await response.json()).error.code).toBe(-32600);
  expect(calls).toHaveLength(0);
  const events = stderr.mock.calls
    .map((args) => String(args[0]))
    .filter((line) => line.includes('"event":"initialize"'));
  expect(events).toHaveLength(0);
});

test("a request body that is not JSON gets a JSON-RPC parse error", async () => {
  // Arrange
  const { base } = await start();

  // Act
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: "{not json",
  });

  // Assert
  expect(response.status).toBe(400);
  expect((await response.json()).error.code).toBe(-32700);
});
