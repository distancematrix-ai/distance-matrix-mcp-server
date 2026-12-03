const SITE = "https://distancematrix.ai";
const ACCOUNT_LOGIN = "https://account.distancematrix.ai/login/";

function utm(url: string, medium: string): string {
  return `${url}?utm_source=mcp&utm_medium=${medium}`;
}

export const LINKS = {
  poweredBy: utm(`${SITE}/`, "tool_result"),
  signup: utm(ACCOUNT_LOGIN, "no_key"),
  dashboard: utm(ACCOUNT_LOGIN, "invalid_key"),
  pricing: utm(`${SITE}/pricing`, "limit"),
  contact: utm(`${SITE}/contact-us`, "element_limit"),
};

export const POWERED_BY = `Powered by Distancematrix.ai — ${LINKS.poweredBy}`;

/** An error whose message is safe to show to the agent and tells it what to do next. */
export class ToolError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "ToolError";
  }
}

/** Error codes caused by slowness; tools append their own retry advice to these. */
export const SLOW_CODES: Record<string, true> = { TIMEOUT: true, DEADLINE_EXCEEDED: true };

export function missingKeyError(): ToolError {
  return new ToolError(
    "No Distancematrix.ai API key was provided. " +
      `Create a free account and copy your key from the dashboard: ${LINKS.signup}. ` +
      "Local server: set the DISTANCEMATRIX_API_KEY environment variable in the MCP client config. " +
      "Remote server: send the key as 'Authorization: Bearer <key>' or 'X-API-Key: <key>'.",
    "NO_KEY",
  );
}

export function requestDeniedError(apiMessage: string | undefined): ToolError {
  return new ToolError(
    "Distancematrix.ai rejected the API key: it is invalid, inactive, or its plan limit is exhausted" +
      (apiMessage ? ` (API: "${apiMessage}")` : "") +
      ". Retrying with the same key will not help. " +
      `Ask the user to copy a valid key from the dashboard (${LINKS.dashboard}), ` +
      `create a free account if they have none (${LINKS.signup}), ` +
      `or upgrade the plan if the limit is used up (${LINKS.pricing}).`,
    "REQUEST_DENIED",
  );
}

export function invalidRequestError(apiMessage: string | undefined): ToolError {
  return new ToolError(
    `Distancematrix.ai rejected the request as invalid${apiMessage ? `: ${apiMessage}` : ""}. ` +
      "Fix the parameters and call the tool again.",
    "INVALID_REQUEST",
  );
}

export function rateLimitedError(): ToolError {
  return new ToolError(
    "Distancematrix.ai rate limit reached (HTTP 429), even after one automatic retry. " +
      "Wait a few seconds and try again later, or send fewer elements per call. " +
      `Higher limits: ${LINKS.pricing}.`,
    "RATE_LIMITED",
  );
}

export function timeoutError(timeoutMs: number): ToolError {
  return new ToolError(
    `The request to Distancematrix.ai timed out after ${Math.round(timeoutMs / 1000)} s.`,
    "TIMEOUT",
  );
}

export function deadlineError(deadlineMs: number): ToolError {
  return new ToolError(
    `The request did not finish within ${Math.round(deadlineMs / 1000)} s and was stopped.`,
    "DEADLINE_EXCEEDED",
  );
}

export function cancelledError(): ToolError {
  return new ToolError("The request was cancelled by the client.", "CANCELLED");
}

export function upstreamError(detail: string): ToolError {
  return new ToolError(
    `The request to Distancematrix.ai did not succeed (${detail}). Try again in a minute.`,
    "UPSTREAM_ERROR",
  );
}

export function uriTooLongError(): ToolError {
  return new ToolError(
    "The addresses are too long to send to Distancematrix.ai in one request. " +
      "Shorten the addresses, pass coordinates instead, or send fewer locations per call.",
    "URI_TOO_LONG",
  );
}

export function unknownApiError(status: string, apiMessage: string | undefined): ToolError {
  return new ToolError(
    `Distancematrix.ai returned status ${status}${apiMessage ? `: ${apiMessage}` : ""}. ` +
      "This is usually temporary; try again.",
    status,
  );
}

export function matrixTooLargeError(origins: number, destinations: number, limit: number): ToolError {
  return new ToolError(
    `Matrix too large: ${origins} origins × ${destinations} destinations = ${origins * destinations} elements, ` +
      `but this server accepts at most ${limit} elements per call. ` +
      "Split the request into several calls with fewer origins or destinations.",
    "MAX_ELEMENTS_EXCEEDED",
  );
}

export function keyElementLimitError(elements: number, apiMessage: string | null | undefined): ToolError {
  const limit = /\d+\s*>\s*(\d+)/.exec(apiMessage ?? "")?.[1];
  return new ToolError(
    `This matrix has ${elements} elements, but the API key allows ` +
      `${limit ? `at most ${limit}` : "fewer"} elements per request. ` +
      "Split it into several calls with fewer origins or destinations. " +
      `To raise the per-request limit, contact Distancematrix.ai: ${LINKS.contact}.`,
    "MAX_DIMENSIONS_EXCEEDED",
  );
}

export function notFoundError(what: string, query: string, hint: string): ToolError {
  return new ToolError(`No ${what} found for "${query}". ${hint}`, "ZERO_RESULTS");
}

/** Removes every occurrence of the given secrets from a string. */
export function redact(text: string, secrets: Array<string | undefined>): string {
  let result = text;
  for (const secret of secrets) {
    if (secret) result = result.split(secret).join("***");
  }
  return result;
}
