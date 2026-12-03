import { setTimeout as delay } from "node:timers/promises";

/** Host the tests configure as the Fast API (`fastBaseUrl`); Fast-only behavior is served only there. */
export const FAST_HOST = "fast.test";

export interface FakeApiOptions {
  /** Per-request element limit of the API key. */
  keyElementLimit?: number;
  /** Locations the fake router cannot resolve. */
  unresolvable?: string[];
  /** Individual "origin>destination" pairs without a route. */
  failedPairs?: string[];
  /**
   * "origin>destination" pairs answered with status OK and empty values. Applies only to requests to {@link FAST_HOST}.
   */
  fastUnroutablePairs?: string[];
  /** HTTP statuses to answer before serving normally, consumed in order. */
  leadingStatuses?: number[];
  /** Retry-After header sent with the leading statuses. */
  retryAfter?: string;
  /** How every request fails, imitating a broken upstream instead of the API. */
  failure?: "html-502" | "network" | "wrong-shape" | "wrong-size";
  /** Answer HTTP 414 when the request URL is longer than this. */
  maxUrlLength?: number;
  /** Delay before answering; honors the request's abort signal. */
  delayMs?: number;
  /** Answer every request with REQUEST_DENIED and this error_message. */
  deniedMessage?: string;
  geocode?: unknown;
}

export interface FakeApi {
  fetch: typeof fetch;
  calls: URL[];
  /** The User-Agent header of every request, in order. */
  userAgents: Array<string | null>;
}

/** A sample of languages this fake accepts; the real API answers unsupported ones with INVALID_REQUEST. */
const LANGUAGES: Record<string, true> = { en: true, de: true, fr: true, es: true, iw: true, "pt-BR": true };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Encodes "o3"/"d5" style locations into a distance so tests can check matrix placement. */
export function fakeDistance(origin: string, destination: string): number {
  return Number(origin.slice(1)) * 1000 + Number(destination.slice(1));
}

/** In-memory imitation of the Distancematrix.ai REST API, shaped like the real API's responses. */
export function fakeApi(options: FakeApiOptions = {}): FakeApi {
  const calls: URL[] = [];
  const userAgents: Array<string | null> = [];
  const leading = [...(options.leadingStatuses ?? [])];
  const unresolvable = new Set(options.unresolvable ?? []);
  const failedPairs = new Set(options.failedPairs ?? []);
  const fastUnroutablePairs = new Set(options.fastUnroutablePairs ?? []);

  const fetchImpl = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push(url);
    userAgents.push(new Headers(init?.headers).get("user-agent"));
    if (options.delayMs) await delay(options.delayMs, undefined, { signal: init?.signal ?? undefined });
    const status = leading.shift();
    if (status !== undefined) {
      const headers: Record<string, string> = options.retryAfter ? { "Retry-After": options.retryAfter } : {};
      return new Response(JSON.stringify({ error: "fake" }), { status, headers });
    }
    if (options.failure === "html-502") return new Response("<html>502 Bad Gateway</html>", { status: 502 });
    if (options.failure === "network") throw new TypeError("fetch failed");
    if (options.failure === "wrong-shape") return json({ status: "OK", rows: "not a list" });
    if (options.maxUrlLength !== undefined && url.href.length > options.maxUrlLength) {
      return new Response("<html>414 Request-URI Too Large</html>", { status: 414 });
    }
    if (options.deniedMessage !== undefined) {
      return json({ status: "REQUEST_DENIED", error_message: options.deniedMessage });
    }
    if (!url.searchParams.get("key")) {
      return json({ status: "REQUEST_DENIED", error_message: "You must use an API key." });
    }
    const language = url.searchParams.get("language");
    if (language !== null && !LANGUAGES[language]) {
      return json({ status: "INVALID_REQUEST", error_message: `Language '${language}' is not supported` });
    }
    if (url.pathname.endsWith("/geocode/json")) {
      return json(options.geocode ?? { result: [], status: "OK" });
    }

    const origins = url.searchParams.get("origins")!.split("|");
    const destinations = url.searchParams.get("destinations")!.split("|");
    const size = origins.length * destinations.length;
    if (options.keyElementLimit !== undefined && size > options.keyElementLimit) {
      return json({
        status: "MAX_DIMENSIONS_EXCEEDED",
        error_message: `Element limit exceeded in the request: ${size} > ${options.keyElementLimit}.`,
      });
    }
    const fast = url.host === FAST_HOST;
    // The accurate API adds live traffic for driving with a departure or arrival time.
    const traffic =
      !fast &&
      (url.searchParams.get("mode") ?? "driving") === "driving" &&
      (url.searchParams.has("departure_time") || url.searchParams.has("arrival_time"));
    if (options.failure === "wrong-size")
      return json({ status: "OK", origin_addresses: [], destination_addresses: [], rows: [] });
    return json({
      origin_addresses: origins.map((origin) => `${origin} resolved`),
      destination_addresses: destinations.map((destination) => `${destination} resolved`),
      rows: origins.map((origin) => ({
        elements: destinations.map((destination) => {
          const pair = `${origin}>${destination}`;
          if (unresolvable.has(origin) || unresolvable.has(destination) || failedPairs.has(pair)) {
            return { origin, destination, status: "ZERO_RESULTS" };
          }
          if (fast && fastUnroutablePairs.has(pair)) {
            return {
              origin,
              destination,
              status: "OK",
              distance: { text: "", value: 0 },
              duration: { text: "", value: 0 },
            };
          }
          return {
            origin,
            destination,
            status: "OK",
            distance: { text: "1 km", value: fakeDistance(origin, destination) },
            duration: { text: "1 min", value: 60 },
            ...(traffic ? { duration_in_traffic: { text: "2 mins", value: 120 } } : {}),
          };
        }),
      })),
      status: "OK",
    });
  };

  return { fetch: fetchImpl as typeof fetch, calls, userAgents };
}
