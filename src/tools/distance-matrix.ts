import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { CallContext, DistanceMatrixApi } from "../api/client.js";
import { computeMatrix } from "../api/matrix.js";
import { ToolError, matrixTooLargeError } from "../errors.js";
import { toApiTimeParams } from "../time.js";
import * as field from "./fields.js";
import { pairsTable, resolvedLines, routingGaps } from "./format.js";
import { PairSchema, toPair } from "./pair.js";
import type { ToolContext, ToolOutput } from "./run.js";

export const DISTANCE_MATRIX_DESCRIPTION =
  "Calculate travel time and distance between many origins and many destinations at once, with real-time traffic. " +
  "Use for delivery ETAs, assigning couriers or drivers to orders, picking the nearest warehouse or store, and " +
  "logistics planning. Supports driving, walking and bicycling. For a single A-to-B trip use travel_time.";

const InputSchema = z.object({
  origins: z
    .array(field.location)
    .min(1)
    .describe('Start points: addresses or "lat,lng" coordinates; include city and country in addresses'),
  destinations: z
    .array(field.location)
    .min(1)
    .describe('End points: addresses or "lat,lng" coordinates; include city and country in addresses'),
  mode: field.mode,
  departure_time: z
    .string()
    .optional()
    .describe(
      'Departure time: "now" or an ISO 8601 date-time with timezone, e.g. "2030-01-15T08:00:00+02:00". ' +
        'Driving with quality "accurate" only: adds duration_in_traffic_s when traffic data is available.',
    ),
  arrival_time: z
    .string()
    .optional()
    .describe(
      'Desired arrival time: "now" or an ISO 8601 date-time with timezone, e.g. "2030-01-15T08:00:00+02:00". ' +
        'Driving with quality "accurate" only: adds duration_in_traffic_s when traffic data is available.',
    ),
  quality: field.quality.describe(
    '"accurate" (default) or "fast", a lighter and quicker API. With "fast", durations do not include live ' +
      "traffic (no duration_in_traffic_s) and addresses are returned in their local language",
  ),
  units: field.units,
  language: field.language,
});
type Input = z.infer<typeof InputSchema>;

const OutputSchema = z.object({
  origin_addresses: z.array(z.string()).describe("Resolved origin addresses, in request order"),
  destination_addresses: z.array(z.string()).describe("Resolved destination addresses, in request order"),
  pairs: z.array(PairSchema).describe("One entry per origin/destination pair, origin-major order"),
  attribution: field.attribution,
});

export function registerDistanceMatrix(server: McpServer, tools: ToolContext): void {
  server.registerTool(
    "distance_matrix",
    {
      title: "Distance matrix",
      description: DISTANCE_MATRIX_DESCRIPTION,
      annotations: field.ANNOTATIONS,
      inputSchema: InputSchema,
      outputSchema: OutputSchema,
    },
    async (input, ctx) =>
      tools.run({
        tool: "distance_matrix",
        request: ctx.mcpReq,
        key: tools.keys.distance,
        elements: input.origins.length * input.destinations.length,
        slowHint:
          input.quality === "fast"
            ? "Send fewer origins or destinations per call, or try again later."
            : 'Try again with quality: "fast", or send fewer origins or destinations per call.',
        body: (key, call) => distanceMatrix(tools.api, input, key, call),
      }),
  );
}

async function distanceMatrix(
  api: DistanceMatrixApi,
  input: Input,
  key: string,
  call: CallContext,
): Promise<ToolOutput> {
  const { origins, destinations } = input;
  const limit = api.config.maxElements;
  if (origins.length * destinations.length > limit) {
    throw matrixTooLargeError(origins.length, destinations.length, limit);
  }
  const params = { ...field.commonParams(input), ...toApiTimeParams(input) };
  const matrix = await computeMatrix(api, { origins, destinations, params, quality: input.quality, key }, call);
  const pairs = origins.flatMap((origin, i) =>
    destinations.map((destination, j) =>
      toPair(origin, destination, matrix.elements[i]![j]!, {
        origin: matrix.originAddresses[i]!,
        destination: matrix.destinationAddresses[j]!,
      }),
    ),
  );
  const okCount = pairs.filter((pair) => pair.status === "OK").length;
  if (okCount === 0) throw noRoutesError(origins, destinations, pairs.length);

  const lines = [
    `Distance matrix: ${origins.length} origin(s) × ${destinations.length} destination(s), ` +
      `${okCount} of ${pairs.length} routes found.`,
    "",
    pairsTable(pairs),
    "",
    resolvedLines(origins, matrix.originAddresses, destinations, matrix.destinationAddresses),
  ];
  const gaps = routingGaps(origins, destinations, pairs);
  if (gaps) {
    lines.push("", `Could not route: ${gaps}. Check these addresses or call geocode first and pass coordinates.`);
  }
  return {
    text: lines.join("\n"),
    structured: {
      origin_addresses: matrix.originAddresses,
      destination_addresses: matrix.destinationAddresses,
      pairs,
    },
  };
}

function noRoutesError(origins: string[], destinations: string[], pairCount: number): ToolError {
  const quoted = (items: string[]) =>
    items
      .slice(0, 5)
      .map((item) => `"${item}"`)
      .join(", ") + (items.length > 5 ? ", ..." : "");
  return new ToolError(
    `No routes found for any of the ${pairCount} pair(s) ` +
      `(origins: ${quoted(origins)}; destinations: ${quoted(destinations)}). ` +
      "Check the addresses for typos and the travel mode, make the addresses more specific, or call " +
      "geocode first and pass coordinates.",
    "ZERO_RESULTS",
  );
}
