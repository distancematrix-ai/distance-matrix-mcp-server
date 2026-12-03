import { keyElementLimitError, upstreamError, uriTooLongError } from "../errors.js";
import { type CallContext, type DistanceMatrixApi, type Quality, throwForStatus } from "./client.js";
import type { ApiElement } from "./responses.js";

export interface MatrixRequest {
  origins: string[];
  destinations: string[];
  /** Extra API query parameters (mode, units, language, departure_time, ...). */
  params: Record<string, string>;
  quality: Quality;
  key: string;
}

export interface MatrixResult {
  originAddresses: string[];
  destinationAddresses: string[];
  /** elements[i][j] is the route from origins[i] to destinations[j]. */
  elements: ApiElement[][];
}

/** Requests the matrix and returns it in request order. */
export async function computeMatrix(
  api: DistanceMatrixApi,
  request: MatrixRequest,
  call: CallContext,
): Promise<MatrixResult> {
  const { origins, destinations, key, quality } = request;
  const params = { ...request.params, origins: origins.join("|"), destinations: destinations.join("|") };
  if (api.requestUrl("distancematrix", params, key, quality).href.length > api.config.maxUrlLength) {
    throw uriTooLongError();
  }

  const response = await api.distanceMatrix(params, key, quality, call);
  if (response.status === "MAX_DIMENSIONS_EXCEEDED") {
    throw keyElementLimitError(origins.length * destinations.length, response.error_message);
  }
  throwForStatus(response.status, response.error_message);

  const rows = response.rows ?? [];
  if (rows.length !== origins.length || rows.some((row) => row.elements.length !== destinations.length)) {
    throw upstreamError("response does not match the requested matrix size");
  }
  // Fill any missing resolved address with the input.
  return {
    originAddresses: origins.map((origin, i) => response.origin_addresses?.[i] || origin),
    destinationAddresses: destinations.map((destination, j) => response.destination_addresses?.[j] || destination),
    elements: rows.map((row) => row.elements),
  };
}
