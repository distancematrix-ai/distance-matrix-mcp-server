import { setTimeout as delay } from "node:timers/promises";
import type * as z from "zod/v4";
import { type ApiConfig, USER_AGENT } from "../config.js";
import {
  type ToolError,
  cancelledError,
  deadlineError,
  invalidRequestError,
  missingKeyError,
  rateLimitedError,
  requestDeniedError,
  timeoutError,
  unknownApiError,
  upstreamError,
  uriTooLongError,
} from "../errors.js";
import {
  type DistanceResponse,
  DistanceResponseSchema,
  type GeocodeResponse,
  GeocodeResponseSchema,
} from "./responses.js";

export type Quality = "accurate" | "fast";
export type Endpoint = "distancematrix" | "geocode";

/** Per-tool-call state shared by every API request the call makes. */
export interface CallContext {
  /** Aborted when the MCP client cancels the call. */
  cancel?: AbortSignal;
  /** Aborted when the tool call's time budget runs out. */
  deadline: AbortSignal;
  deadlineMs: number;
  usage: { apiCalls: number };
}

export function createCallContext(config: ApiConfig, cancel?: AbortSignal): CallContext {
  return {
    cancel,
    deadline: AbortSignal.timeout(config.callDeadlineMs),
    deadlineMs: config.callDeadlineMs,
    usage: { apiCalls: 0 },
  };
}

const DEFAULT_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 5_000;

export type Sleep = (ms: number, signal: AbortSignal) => Promise<void>;

/** Thin client over the Distancematrix.ai REST API. The key is only ever placed in the request URL. */
export class DistanceMatrixApi {
  constructor(
    readonly config: ApiConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly sleep: Sleep = (ms, signal) => delay(ms, undefined, { signal }),
  ) {}

  requestUrl(endpoint: Endpoint, params: Record<string, string>, key: string, quality: Quality): URL {
    const base = quality === "fast" ? this.config.fastBaseUrl : this.config.accurateBaseUrl;
    const url = new URL(`${base}/maps/api/${endpoint}/json`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    url.searchParams.set("key", key);
    return url;
  }

  async distanceMatrix(
    params: Record<string, string>,
    key: string,
    quality: Quality,
    call: CallContext,
  ): Promise<DistanceResponse> {
    const body = await this.request(this.requestUrl("distancematrix", params, key, quality), call);
    return parseResponse(DistanceResponseSchema, body);
  }

  async geocode(
    params: Record<string, string>,
    key: string,
    quality: Quality,
    call: CallContext,
  ): Promise<GeocodeResponse> {
    const body = await this.request(this.requestUrl("geocode", params, key, quality), call);
    return parseResponse(GeocodeResponseSchema, body);
  }

  private async request(url: URL, call: CallContext): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const stopped = stopReason(call, undefined, this.config.timeoutMs);
      if (stopped) throw stopped;

      const perRequest = AbortSignal.timeout(this.config.timeoutMs);
      const signal = AbortSignal.any([perRequest, call.deadline, ...(call.cancel ? [call.cancel] : [])]);
      let status: number;
      let retryAfter: string | null;
      let text: string;
      call.usage.apiCalls++;
      try {
        const response = await this.fetchImpl(url, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          signal,
        });
        status = response.status;
        retryAfter = response.headers.get("retry-after");
        text = await response.text();
      } catch {
        throw stopReason(call, perRequest, this.config.timeoutMs) ?? upstreamError("network error");
      }

      if (status === 429) {
        if (attempt > 0) throw rateLimitedError();
        const seconds = Number(retryAfter);
        const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : DEFAULT_RETRY_DELAY_MS;
        try {
          await this.sleep(Math.min(wait, MAX_RETRY_DELAY_MS), signal);
        } catch {
          throw stopReason(call, perRequest, this.config.timeoutMs) ?? rateLimitedError();
        }
        continue;
      }
      if (status === 414) throw uriTooLongError();

      try {
        return JSON.parse(text);
      } catch {
        throw upstreamError(status >= 500 ? `HTTP ${status}` : `unexpected HTTP ${status} response`);
      }
    }
  }
}

/** Explains why a request was stopped, or undefined when it was not stopped by a signal. */
function stopReason(call: CallContext, perRequest: AbortSignal | undefined, timeoutMs: number): ToolError | undefined {
  if (call.cancel?.aborted) return cancelledError();
  if (call.deadline.aborted) return deadlineError(call.deadlineMs);
  if (perRequest?.aborted) return timeoutError(timeoutMs);
  return undefined;
}

function parseResponse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw upstreamError("unexpected response format");
  return parsed.data;
}

/** Converts a non-OK top-level API status into an agent-readable error. */
export function throwForStatus(status: string, message: string | null | undefined): void {
  const apiMessage = message ?? undefined;
  switch (status) {
    case "OK":
      return;
    case "REQUEST_DENIED":
      if (apiMessage?.includes("must use an API key")) throw missingKeyError();
      throw requestDeniedError(apiMessage);
    case "INVALID_REQUEST":
      throw invalidRequestError(apiMessage);
    default:
      throw unknownApiError(status, apiMessage);
  }
}
