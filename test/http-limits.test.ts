import { connect as tcpConnect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, expect, test } from "vitest";
import { loadHttpConfig } from "../src/config.js";
import { KEY, cleanUp, postInitialize, postToolCall, start } from "./http-helpers.js";

afterEach(cleanUp);

test("one key opening many sessions in a row is served", async () => {
  // Arrange
  const { base } = await start({ ...loadHttpConfig({}), shutdownDelayMs: 0 });

  // Act
  const statuses = [];
  for (let i = 0; i < 40; i++) statuses.push((await postInitialize(base, { "X-API-Key": KEY })).status);

  // Assert
  expect(statuses).toEqual(Array(40).fill(200));
});

test("requests of one key above its concurrency limit are refused until a slot frees up", async () => {
  // Arrange
  const { base } = await start({ keyMaxConcurrent: 2 }, { delayMs: 300 });
  const send = () => postToolCall(base, { "X-API-Key": KEY });

  // Act
  const statuses = (await Promise.all([send(), send(), send()]))
    .map((response) => response.status)
    .sort((a, b) => a - b);
  const afterwards = await send();

  // Assert
  expect(statuses).toEqual([200, 200, 429]);
  expect(afterwards.status).toBe(200);
});

test("requests above the server's concurrency limit are refused whatever their keys", async () => {
  // Arrange
  const { base } = await start({ maxConcurrent: 2 }, { delayMs: 300 });

  // Act
  const responses = await Promise.all(
    ["key-a", "key-b", "key-c"].map((key) => postToolCall(base, { "X-API-Key": key })),
  );

  // Assert
  expect(responses.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 200, 503]);
});

test("a client that sends headers but trickles its body does not take a concurrency slot", async () => {
  // Arrange
  const { base, port } = await start({ maxConcurrent: 1 });
  const slow = tcpConnect(port, "127.0.0.1");
  slow.write(
    "POST /mcp HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n" +
      "Accept: application/json, text/event-stream\r\nX-API-Key: slow\r\nContent-Length: 1000\r\n\r\n{",
  );
  await delay(50);

  // Act
  const response = await postToolCall(base, { "X-API-Key": KEY });
  slow.destroy();

  // Assert
  expect(response.status).toBe(200);
});

test("pipelined requests on a dropped connection give their concurrency slots back", async () => {
  // Arrange
  const { base, port } = await start({ maxConcurrent: 2 }, { delayMs: 200 });
  const call = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "travel_time", arguments: { origin: "o1", destination: "d1" } },
  });
  const message =
    "POST /mcp HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n" +
    "Accept: application/json, text/event-stream\r\nMCP-Protocol-Version: 2025-06-18\r\nX-API-Key: k\r\n" +
    `Content-Length: ${Buffer.byteLength(call)}\r\n\r\n${call}`;
  const socket = tcpConnect(port, "127.0.0.1");
  socket.write(message + message);
  await delay(50);
  socket.destroy();
  await delay(400);

  // Act
  const responses = await Promise.all([
    postToolCall(base, { "X-API-Key": "a" }),
    postToolCall(base, { "X-API-Key": "b" }),
  ]);

  // Assert
  expect(responses.map((response) => response.status)).toEqual([200, 200]);
});
