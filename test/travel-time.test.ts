import { expect, test } from "vitest";
import { connect, textOf } from "./helpers.js";

test("travel_time sends an ISO departure time to the API as a Unix timestamp", async () => {
  // Arrange
  const { client, calls } = await connect();

  // Act
  const result = await client.callTool({
    name: "travel_time",
    arguments: { origin: "o1", destination: "d2", departure_time: "2030-01-15T08:00:00+02:00" },
  });

  // Assert
  expect(result.isError).toBeFalsy();
  expect(calls[0]!.searchParams.get("departure_time")).toBe(String(Date.UTC(2030, 0, 15, 6) / 1000));
  expect(result.structuredContent).toMatchObject({ origin: "o1", destination: "d2", distance_m: 1002 });
});

test("travel_time text gives the time at the requested time as the trip time and the usual time as an aside", async () => {
  // Arrange
  const { client } = await connect();

  // Act
  const result = await client.callTool({
    name: "travel_time",
    arguments: { origin: "o1", destination: "d2", departure_time: "now" },
  });

  // Assert
  expect(textOf(result)).toMatch(/: 1 km, 2 min at the requested time with expected traffic \(usual: 1 min\)\./);
});

test("travel_time names both addresses when no route is found", async () => {
  // Arrange
  const { client } = await connect({ unresolvable: ["d9"] });

  // Act
  const result = await client.callTool({ name: "travel_time", arguments: { origin: "o1", destination: "d9" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain('from "o1" to "d9"');
  expect(textOf(result)).toContain("geocode");
});
