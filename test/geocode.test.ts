import { expect, test } from "vitest";
import { connect, textOf } from "./helpers.js";

test("geocode ignores results without a formatted address", async () => {
  // Arrange
  const placeholder = {
    address_components: null,
    formatted_address: "",
    geometry: { location: { lat: 0, lng: 0 }, location_type: "APPROXIMATE" },
    types: ["locality", "political"],
  };
  const { client } = await connect({ geocode: { result: [placeholder], status: "OK" } });

  // Act
  const result = await client.callTool({ name: "geocode", arguments: { address: "zzqqxx nowhere" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain('No location found for "zzqqxx nowhere"');
});

test("geocode with quality fast treats UNKNOWN_ERROR as no match and suggests the accurate geocoder", async () => {
  // Arrange
  const { client } = await connect({ geocode: { status: "UNKNOWN_ERROR" } });

  // Act
  const result = await client.callTool({ name: "geocode", arguments: { address: "zzqqxx", quality: "fast" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain('No location found for "zzqqxx"');
  expect(textOf(result)).toContain('quality: "accurate"');
  expect(textOf(result)).not.toContain("usually temporary");
});

const geocodeHit = (n: number) => ({
  formatted_address: `Street ${n}`,
  geometry: { location: { lat: n, lng: n }, location_type: "ROOFTOP" },
  types: ["street_address"],
});

test("geocode returns up to three results with their addresses and coordinates", async () => {
  // Arrange
  const { client } = await connect({
    geocode: {
      result: [1, 2, 3, 4].map((n) => ({ ...geocodeHit(n), types: ["premise"] })),
      status: "OK",
    },
  });

  // Act
  const result = await client.callTool({ name: "geocode", arguments: { address: "Street" } });

  // Assert
  expect((result.structuredContent as { results: unknown[] }).results).toEqual(
    [1, 2, 3].map((n) => ({ formatted_address: `Street ${n}`, lat: n, lng: n })),
  );
  expect(textOf(result)).not.toMatch(/ROOFTOP|premise/);
});

test("geocode with quality fast keeps the result types", async () => {
  // Arrange
  const { client } = await connect({ geocode: { result: [geocodeHit(1)], status: "OK" } });

  // Act
  const result = await client.callTool({ name: "geocode", arguments: { address: "Street", quality: "fast" } });

  // Assert
  expect((result.structuredContent as { results: unknown[] }).results).toEqual([
    { formatted_address: "Street 1", lat: 1, lng: 1, place_types: ["street_address"] },
  ]);
  expect(textOf(result)).toContain("(street_address)");
  expect(textOf(result)).not.toContain("ROOFTOP");
});

test("geocode with quality fast calls the fast API host", async () => {
  // Arrange
  const { client, calls } = await connect({
    geocode: { result: [{ formatted_address: "A", geometry: { location: { lat: 1, lng: 2 } } }], status: "OK" },
  });

  // Act
  await client.callTool({ name: "geocode", arguments: { address: "A", quality: "fast" } });

  // Assert
  expect(calls[0]!.host).toBe("fast.test");
});

test("reverse_geocode sends tiny coordinates in plain decimal notation", async () => {
  // Arrange
  const { client, calls } = await connect({
    geocode: { result: [{ formatted_address: "Somewhere", geometry: { location: { lat: 0, lng: 0 } } }], status: "OK" },
  });

  // Act
  const result = await client.callTool({ name: "reverse_geocode", arguments: { lat: 1e-7, lng: -12.5 } });

  // Assert
  expect(result.isError).toBeFalsy();
  expect(calls[0]!.searchParams.get("latlng")).toBe("0.0000001,-12.5");
});

test("an UNKNOWN_ERROR from the accurate geocoder stays a try-again error, not a missing address", async () => {
  // Arrange
  const { client } = await connect({ geocode: { status: "UNKNOWN_ERROR" } });

  // Act
  const result = await client.callTool({ name: "geocode", arguments: { address: "Street 1" } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain("try again");
  expect(textOf(result)).not.toContain("No location found");
});

test("reverse_geocode names the coordinates when no address is found", async () => {
  // Arrange
  const { client } = await connect({ geocode: { result: [], status: "OK" } });

  // Act
  const result = await client.callTool({ name: "reverse_geocode", arguments: { lat: 0, lng: -30 } });

  // Assert
  expect(result.isError).toBe(true);
  expect(textOf(result)).toContain('No street address found for "0,-30"');
});
