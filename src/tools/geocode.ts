import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { type CallContext, type DistanceMatrixApi, type Quality, throwForStatus } from "../api/client.js";
import type { GeocodeResponse } from "../api/responses.js";
import { ToolError, notFoundError } from "../errors.js";
import * as field from "./fields.js";
import type { ToolContext, ToolOutput } from "./run.js";

export const GEOCODE_DESCRIPTION =
  "Convert an address or place name into latitude/longitude coordinates and a normalized formatted address. " +
  "Use before routing when you have messy or partial addresses, or to validate an address.";

export const REVERSE_GEOCODE_DESCRIPTION = "Convert latitude/longitude coordinates into the nearest street address.";

const GeocodeInputSchema = z.object({
  address: z
    .string()
    .trim()
    .min(1)
    .max(field.MAX_LOCATION_LENGTH)
    .describe("Address or place name; include city and country when known for better accuracy"),
  quality: field.quality.describe(
    '"accurate" (default) or "fast", a lighter and quicker API. With "fast", the address is returned ' +
      "in its local language",
  ),
  language: field.language,
});

const ReverseGeocodeInputSchema = z.object({
  lat: z.number().min(-90).max(90).describe("Latitude in decimal degrees"),
  lng: z.number().min(-180).max(180).describe("Longitude in decimal degrees"),
  quality: field.quality.describe(
    '"accurate" (default) or "fast", a lighter and quicker API. With "fast", the address is returned ' +
      "in its local language",
  ),
  language: field.language,
});

const GeocodeHitSchema = z.object({
  formatted_address: z.string(),
  lat: z.number(),
  lng: z.number(),
  place_types: z
    .array(z.string())
    .optional()
    .describe('What the result is, e.g. ["street_address"] or ["locality"]; quality "fast" only'),
});
type GeocodeHit = z.infer<typeof GeocodeHitSchema>;

const OutputSchema = z.object({ results: z.array(GeocodeHitSchema), attribution: field.attribution });

const MAX_GEOCODE_RESULTS = 3;

export function registerGeocode(server: McpServer, tools: ToolContext): void {
  server.registerTool(
    "geocode",
    {
      title: "Geocode address",
      description: GEOCODE_DESCRIPTION,
      annotations: field.ANNOTATIONS,
      inputSchema: GeocodeInputSchema,
      outputSchema: OutputSchema,
    },
    async (input, ctx) =>
      tools.run({
        tool: "geocode",
        request: ctx.mcpReq,
        key: tools.keys.geocoding,
        elements: 1,
        slowHint: slowHint(input.quality),
        body: (key, call) =>
          geocodeQuery(
            tools.api,
            { key, call, quality: input.quality, params: { address: input.address, ...field.commonParams(input) } },
            notFoundError(
              "location",
              input.address,
              "Make the address more specific (street, city, country) or check it for typos.",
            ),
          ),
      }),
  );
}

export function registerReverseGeocode(server: McpServer, tools: ToolContext): void {
  server.registerTool(
    "reverse_geocode",
    {
      title: "Reverse geocode coordinates",
      description: REVERSE_GEOCODE_DESCRIPTION,
      annotations: field.ANNOTATIONS,
      inputSchema: ReverseGeocodeInputSchema,
      outputSchema: OutputSchema,
    },
    async (input, ctx) => {
      const latlng = `${coordinate(input.lat)},${coordinate(input.lng)}`;
      return tools.run({
        tool: "reverse_geocode",
        request: ctx.mcpReq,
        key: tools.keys.geocoding,
        elements: 1,
        slowHint: slowHint(input.quality),
        body: (key, call) =>
          geocodeQuery(
            tools.api,
            { key, call, quality: input.quality, params: { latlng, ...field.commonParams(input) } },
            notFoundError(
              "street address",
              latlng,
              "Check that lat and lng are not swapped; points far from any road (e.g. at sea) have no address.",
            ),
          ),
      });
    },
  );
}

function slowHint(quality: Quality): string {
  return quality === "fast" ? "Try again later." : 'Try again with quality: "fast", or try again later.';
}

/** Formats a coordinate in plain decimal notation (never exponent form). */
function coordinate(value: number): string {
  return (value === 0 ? 0 : value).toFixed(7).replace(/\.?0+$/, "");
}

interface GeocodeRequest {
  key: string;
  call: CallContext;
  quality: Quality;
  params: Record<string, string>;
}

async function geocodeQuery(api: DistanceMatrixApi, request: GeocodeRequest, notFound: ToolError): Promise<ToolOutput> {
  const { key, call, quality, params } = request;
  const response = await api.geocode(params, key, quality, call);
  if (quality === "fast" && response.status === "UNKNOWN_ERROR") {
    // With quality "fast", UNKNOWN_ERROR is treated as no match.
    throw new ToolError(
      `${notFound.message} If the input looks correct, try again with quality: "accurate".`,
      "ZERO_RESULTS",
    );
  }
  if (response.status !== "ZERO_RESULTS") throwForStatus(response.status, response.error_message);
  const hits = toGeocodeHits(response, quality);
  if (hits.length === 0) throw notFound;
  return { text: geocodeLines(hits), structured: { results: hits } };
}

/**
 * Keeps at most three results that have a non-empty formatted_address. Result types are kept for the Fast API only.
 */
function toGeocodeHits(response: GeocodeResponse, quality: Quality): GeocodeHit[] {
  return (response.result ?? [])
    .filter((result) => (result.formatted_address ?? "").trim() !== "")
    .slice(0, MAX_GEOCODE_RESULTS)
    .map((result) => ({
      formatted_address: result.formatted_address!.trim(),
      lat: result.geometry.location.lat,
      lng: result.geometry.location.lng,
      ...(quality === "fast" && result.types?.length ? { place_types: result.types } : {}),
    }));
}

function geocodeLines(hits: GeocodeHit[]): string {
  return hits
    .map(
      (hit, index) =>
        `${index + 1}. ${hit.formatted_address} — ${hit.lat}, ${hit.lng}` +
        (hit.place_types ? ` (${hit.place_types.join(", ")})` : ""),
    )
    .join("\n");
}
