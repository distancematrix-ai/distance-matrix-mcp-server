import { request as httpRequest } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, expect, test } from "vitest";
import { loadHttpConfig } from "../src/config.js";
import { createHttpServer, listen } from "../src/http/server.js";
import { fakeApi } from "./fake-api.js";
import {
  API_CONFIG,
  HTTP_CONFIG,
  KEY,
  cleanUp,
  postInitialize,
  postToolCall,
  rawRequest,
  start,
} from "./http-helpers.js";

afterEach(cleanUp);

test("a request target that is not a valid URL does not take the server down", async () => {
  // Arrange
  const { base, port } = await start();

  // Act
  await rawRequest(port, "GET http://a:xx/ HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  const health = await fetch(`${base}/healthz`);

  // Assert
  expect(health.status).toBe(200);
});

test("the server keeps idle connections open for the configured keep-alive window", async () => {
  // Arrange
  const { http } = await start();

  // Assert
  expect(http.server.keepAliveTimeout).toBeGreaterThan(60_000);
});

test("on shutdown the server reports unhealthy for the shutdown delay before it stops accepting connections", async () => {
  // Arrange
  const { base, http } = await start({ shutdownDelayMs: 300 });

  // Act
  const stopped = http.shutdown();
  const during = await fetch(`${base}/healthz`);
  const served = await postInitialize(base);
  await stopped;
  const after = await fetch(`${base}/healthz`).then(
    (response) => response.status,
    () => "refused",
  );

  // Assert
  expect(during.status).toBe(503);
  expect(served.status).toBe(200);
  expect(after).toBe("refused");
});

test("shutdown ends as soon as the requests in progress are answered, not at the shutdown timeout", async () => {
  // Arrange
  const { base, http } = await start({ shutdownTimeoutMs: 20_000 }, { delayMs: 300 });
  const inProgress = postToolCall(base, { "X-API-Key": KEY });
  await delay(50);

  // Act
  const started = Date.now();
  await http.shutdown();
  const elapsed = Date.now() - started;

  // Assert
  expect((await inProgress).status).toBe(200);
  expect(elapsed).toBeLessThan(5_000);
});

test("listening on an address that is already in use fails instead of leaving a server that never listens", async () => {
  // Arrange
  const { port } = await start();
  const second = createHttpServer(HTTP_CONFIG, API_CONFIG, fakeApi().fetch);

  // Act
  const attempt = listen(second.server, port, "127.0.0.1");

  // Assert
  await expect(attempt).rejects.toMatchObject({ code: "EADDRINUSE" });
});

test("a public bind without public host names is a configuration error", () => {
  // Act
  const load = () => loadHttpConfig({ HOST: "0.0.0.0" });

  // Assert
  expect(load).toThrow(/DM_ALLOWED_HOSTS/);
});

test("a second shutdown signal waits for the first shutdown to finish", async () => {
  // Arrange
  const { base, http } = await start({ shutdownDelayMs: 200 });
  void http.shutdown();

  // Act
  await http.shutdown();
  const health = await fetch(`${base}/healthz`).then(
    (response) => response.status,
    () => "refused",
  );

  // Assert
  expect(health).toBe("refused");
});

test("allowed host names match whatever their case in the configuration", async () => {
  // Arrange
  const { port } = await start(loadHttpConfig({ DM_ALLOWED_HOSTS: "MCP.Example.com" }));

  // Act
  const status = await new Promise<number | undefined>((resolve) => {
    httpRequest({ port, path: "/", headers: { Host: "mcp.example.com" } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).end();
  });

  // Assert
  expect(status).toBe(200);
});

test("the health check answers HEAD as well as GET", async () => {
  // Arrange
  const { base } = await start();

  // Act
  const head = await fetch(`${base}/healthz`, { method: "HEAD" });

  // Assert
  expect(head.status).toBe(200);
});
