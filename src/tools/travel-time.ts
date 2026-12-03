import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { CallContext, DistanceMatrixApi } from "../api/client.js";
import { computeMatrix } from "../api/matrix.js";
import { ToolError } from "../errors.js";
import { toApiTimeParams } from "../time.js";
import * as field from "./fields.js";
import { describePair } from "./format.js";
import { PairSchema, toPair } from "./pair.js";
import type { ToolContext, ToolOutput } from "./run.js";

export const TRAVEL_TIME_DESCRIPTION =
  "Get travel time and distance for one trip from A to B, optionally at a given departure time with live traffic. " +
  "Use for questions like 'how long to drive from X to Y at 8am'.";

const InputSchema = z.object({
  origin: field.location.describe(
    'Start point: address or "lat,lng" coordinates; include city and country in addresses',
  ),
  destination: field.location.describe(
    'End point: address or "lat,lng" coordinates; include city and country in addresses',
  ),
  mode: field.mode,
  departure_time: z
    .string()
    .optional()
    .describe(
      'Departure time: "now" or an ISO 8601 date-time with timezone, e.g. "2030-01-15T08:00:00+02:00". ' +
        "Driving only: adds duration_in_traffic_s when traffic data is available.",
    ),
  units: field.units,
  language: field.language,
});
type Input = z.infer<typeof InputSchema>;

const OutputSchema = PairSchema.extend({
  origin_address: z.string(),
  destination_address: z.string(),
  attribution: field.attribution,
});

export function registerTravelTime(server: McpServer, tools: ToolContext): void {
  server.registerTool(
    "travel_time",
    {
      title: "Travel time",
      description: TRAVEL_TIME_DESCRIPTION,
      annotations: field.ANNOTATIONS,
      inputSchema: InputSchema,
      outputSchema: OutputSchema,
    },
    async (input, ctx) =>
      tools.run({
        tool: "travel_time",
        request: ctx.mcpReq,
        key: tools.keys.distance,
        elements: 1,
        slowHint: "Try again later.",
        body: (key, call) => travelTime(tools.api, input, key, call),
      }),
  );
}

async function travelTime(api: DistanceMatrixApi, input: Input, key: string, call: CallContext): Promise<ToolOutput> {
  const params = { ...field.commonParams(input), ...toApiTimeParams(input) };
  const matrix = await computeMatrix(
    api,
    { origins: [input.origin], destinations: [input.destination], params, quality: "accurate", key },
    call,
  );
  const originAddress = matrix.originAddresses[0]!;
  const destinationAddress = matrix.destinationAddresses[0]!;
  const pair = toPair(input.origin, input.destination, matrix.elements[0]![0]!, {
    origin: originAddress,
    destination: destinationAddress,
  });
  if (pair.status !== "OK") {
    throw new ToolError(
      `No ${input.mode ?? "driving"} route found from "${input.origin}" to "${input.destination}" ` +
        `(${pair.status}). Check both addresses, make them more specific, or call geocode first and ` +
        "pass coordinates.",
      pair.status,
    );
  }
  return {
    text: `${originAddress} → ${destinationAddress}: ${describePair(pair)}.`,
    structured: { ...pair, origin_address: originAddress, destination_address: destinationAddress },
  };
}
