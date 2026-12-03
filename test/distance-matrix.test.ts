import { expect, test } from "vitest";
import { FAST_HOST, fakeDistance } from "./fake-api.js";
import { connect, range, textOf } from "./helpers.js";

type Pairs = Array<{ origin: string; destination: string; distance_m?: number; status: string }>;

test("distance_matrix returns every pair in request order with the resolved addresses", async () => {
  // Arrange
  const { client, calls } = await connect({ keyElementLimit: 100 });
  const origins = range("o", 7);
  const destinations = range("d", 9);

  // Act
  const result = await client.callTool({ name: "distance_matrix", arguments: { origins, destinations } });

  // Assert
  expect(result.isError).toBeFalsy();
  expect(calls).toHaveLength(1);
  const output = result.structuredContent as {
    pairs: Pairs;
    origin_addresses: string[];
    destination_addresses: string[];
  };
  expect(output.pairs.map((pair) => [pair.origin, pair.destination, pair.distance_m])).toEqual(
    origins.flatMap((origin) => destinations.map((d) => [origin, d, fakeDistance(origin, d)])),
  );
  expect(output.origin_addresses).toEqual(origins.map((o) => `${o} resolved`));
  expect(output.destination_addresses).toEqual(destinations.map((d) => `${d} resolved`));
});

test("distance_matrix above the key's per-request limit is refused with the limit named", async () => {
  // Arrange
  const { client, calls, logs } = await connect({ keyElementLimit: 20 });

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: range("o", 5), destinations: range("d", 5) },
  });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain(
    "This matrix has 25 elements, but the API key allows at most 20 elements per request",
  );
  expect(textOf(result)).toContain("/contact-us");
  expect(textOf(result)).not.toContain("/pricing");
  expect(calls).toHaveLength(1);
  expect(logs.at(-1)).toMatchObject({
    event: "tool_call",
    elements: 25,
    api_calls: 1,
    status: "MAX_DIMENSIONS_EXCEEDED",
  });
});

test("distance_matrix whose addresses do not fit into one request URL is refused without calling the API", async () => {
  // Arrange
  const { client, calls } = await connect({ config: { maxUrlLength: 400 } });
  const origins = range("", 6).map((i) => `o${i.padStart(59, "0")}`);

  // Act
  const result = await client.callTool({ name: "distance_matrix", arguments: { origins, destinations: ["d1"] } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("too long");
  expect(calls).toHaveLength(0);
});

test("distance_matrix text shows at most 25 rows while structuredContent keeps every pair", async () => {
  // Arrange
  const { client } = await connect();

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: range("o", 5), destinations: range("d", 6) },
  });

  // Assert
  const tableRows = textOf(result)
    .split("\n")
    .filter((line) => /^\| \d+ \|/.test(line));
  expect(tableRows).toHaveLength(25);
  expect(textOf(result)).toContain("Showing 25 of 30 pairs");
  expect((result.structuredContent as { pairs: unknown[] }).pairs).toHaveLength(30);
});

test("distance_matrix text shows what each address was resolved to", async () => {
  // Arrange
  const { client } = await connect();

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1", "o2"], destinations: ["d1"] },
  });

  // Assert
  expect(textOf(result)).toContain("Origins: 1. o1 → o1 resolved; 2. o2 → o2 resolved");
  expect(textOf(result)).toContain("Destinations: 1. d1 → d1 resolved");
});

test("distance_matrix rejects matrices above DM_MAX_ELEMENTS without calling the API", async () => {
  // Arrange
  const { client, calls } = await connect({ config: { maxElements: 20 } });

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: range("o", 5), destinations: range("d", 5) },
  });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("5 origins × 5 destinations = 25 elements");
  expect(textOf(result)).toContain("at most 20");
  expect(calls).toHaveLength(0);
});

test("distance_matrix names an unresolvable origin and a single failed pair but returns the routes it found", async () => {
  // Arrange
  const { client } = await connect({ unresolvable: ["o9"], failedPairs: ["o1>d2"] });

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1", "o2", "o9"], destinations: ["d1", "d2"] },
  });

  // Assert
  expect(result.isError).toBeFalsy();
  expect(textOf(result)).toContain('origin "o9"');
  expect(textOf(result)).toContain('"o1" → "d2" (ZERO_RESULTS)');
  expect(textOf(result)).toContain("3 of 6 routes found");
});

test("distance_matrix with quality fast keeps a pair of identical points as a 0 m route", async () => {
  // Arrange
  const { client } = await connect({ fastUnroutablePairs: ["o1>o1", "o1>d2"] });

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1"], destinations: ["o1", "d2"], quality: "fast" },
  });

  // Assert
  expect(result.isError).toBeFalsy();
  const [samePoint, unroutable] = (result.structuredContent as { pairs: Pairs }).pairs;
  expect(samePoint).toMatchObject({ origin: "o1", destination: "o1", status: "OK", distance_m: 0 });
  expect(unroutable).toMatchObject({ origin: "o1", destination: "d2", status: "ZERO_RESULTS" });
  expect(textOf(result)).not.toContain('"o1" → "o1"');
});

test("distance_matrix reports a pair with empty values as unroutable, not as a 0 m route", async () => {
  // Arrange
  const { client } = await connect({ fastUnroutablePairs: ["o1>d2"] });

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1", "o2"], destinations: ["d1", "d2"], quality: "fast" },
  });

  // Assert
  expect(result.isError).toBeFalsy();
  const pairs = (result.structuredContent as { pairs: Pairs }).pairs;
  expect(pairs[1]).toEqual({ origin: "o1", destination: "d2", status: "ZERO_RESULTS" });
  expect(textOf(result)).toContain("3 of 4 routes found");
  expect(textOf(result)).toContain('"o1" → "d2" (ZERO_RESULTS)');
});

test("distance_matrix fails with the inputs named when no pair can be routed", async () => {
  // Arrange
  const { client } = await connect({ unresolvable: ["o9"] });

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o9"], destinations: ["d1"] },
  });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain('origins: "o9"');
  expect(textOf(result)).toContain("geocode");
});

test("distance_matrix sends arrival_time as a Unix timestamp and passes now through", async () => {
  // Arrange
  const { client, calls } = await connect();

  // Act
  await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1"], destinations: ["d1"], arrival_time: "2030-01-15T06:00:00Z" },
  });
  await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1"], destinations: ["d1"], departure_time: "now" },
  });

  // Assert
  expect(calls[0]!.searchParams.get("arrival_time")).toBe(String(Date.UTC(2030, 0, 15, 6) / 1000));
  expect(calls[1]!.searchParams.get("departure_time")).toBe("now");
});

test.each([
  ["a time without a timezone", { departure_time: "2030-01-15T08:00:00" }, "timezone"],
  ["a date that does not exist", { departure_time: "2030-02-30T08:00:00Z" }, "valid ISO 8601"],
  ["both departure and arrival", { departure_time: "now", arrival_time: "now" }, "not both"],
])("distance_matrix rejects %s before calling the API", async (_, times, expected) => {
  // Arrange
  const { client, calls } = await connect();

  // Act
  const result = await client.callTool({
    name: "distance_matrix",
    arguments: { origins: ["o1"], destinations: ["d1"], ...times },
  });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain(expected);
  expect(calls).toHaveLength(0);
});

test("distance_matrix reports live traffic for a driving departure on the accurate API and none on the fast one", async () => {
  // Arrange
  const { client, calls } = await connect();
  const args = { origins: ["o1"], destinations: ["d1"], departure_time: "now" };

  // Act
  const accurate = await client.callTool({ name: "distance_matrix", arguments: args });
  const fast = await client.callTool({ name: "distance_matrix", arguments: { ...args, quality: "fast" } });

  // Assert
  expect(calls.map((url) => url.host)).toEqual(["accurate.test", FAST_HOST]);
  expect(
    (accurate.structuredContent as { pairs: Array<{ duration_in_traffic_s?: number }> }).pairs[0]!
      .duration_in_traffic_s,
  ).toBe(120);
  expect(textOf(accurate)).toContain("| 2 min |");
  expect(
    (fast.structuredContent as { pairs: Array<{ duration_in_traffic_s?: number }> }).pairs[0]!.duration_in_traffic_s,
  ).toBeUndefined();
});
