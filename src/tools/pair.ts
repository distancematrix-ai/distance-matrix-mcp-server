import * as z from "zod/v4";
import type { ApiElement } from "../api/responses.js";

/** One origin/destination route as the routing tools return it. */
export const PairSchema = z.object({
  origin: z.string().describe("Origin as sent in the request"),
  destination: z.string().describe("Destination as sent in the request"),
  distance_m: z.number().optional().describe("Route distance in meters"),
  distance_text: z.string().optional().describe("Human-readable distance in the requested units"),
  duration_s: z.number().optional().describe("Usual travel time, seconds"),
  duration_in_traffic_s: z
    .number()
    .optional()
    .describe(
      "Travel time at the requested time with expected traffic, seconds; the trip time to give when present. " +
        "Can be shorter than duration_s when traffic is lighter than usual (driving with departure_time or " +
        "arrival_time only)",
    ),
  status: z.string().describe('"OK" or the reason the route is missing, e.g. "ZERO_RESULTS"'),
});
export type Pair = z.infer<typeof PairSchema>;

/**
 * Normalizes one element of the API matrix. `resolved` holds the addresses the API resolved the
 * origin and destination to.
 */
export function toPair(
  origin: string,
  destination: string,
  element: ApiElement,
  resolved: { origin: string; destination: string },
): Pair {
  // An element with an empty distance text carries no route, unless both points resolve to the same address.
  const emptyAnswer = element.status === "OK" && element.distance?.text === "";
  const unroutable = emptyAnswer && resolved.origin !== resolved.destination;
  const pair: Pair = { origin, destination, status: unroutable ? "ZERO_RESULTS" : element.status };
  if (pair.status !== "OK") return pair;
  if (element.distance) {
    pair.distance_m = element.distance.value;
    if (element.distance.text) pair.distance_text = element.distance.text;
  }
  if (element.duration) pair.duration_s = element.duration.value;
  if (element.duration_in_traffic) pair.duration_in_traffic_s = element.duration_in_traffic.value;
  return pair;
}
