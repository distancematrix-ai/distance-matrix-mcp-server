import { ToolError } from "./errors.js";

const ISO_WITH_ZONE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](\d{2}):?(\d{2}))$/i;

function invalidTime(field: string, value: string): ToolError {
  return new ToolError(
    `${field} must be "now" or a valid ISO 8601 date-time with a timezone, ` +
      `e.g. "2030-01-15T08:00:00+02:00" or "2030-01-15T06:00:00Z"; got "${value}". ` +
      "Use the timezone of the origin location when the user gives a local time.",
    "INVALID_TIME",
  );
}

/**
 * Converts an agent-supplied time ("now" or ISO 8601 with a timezone) to the
 * API format ("now" or a Unix timestamp in seconds).
 */
export function toApiTime(value: string, field: string): string {
  const trimmed = value.trim();
  if (trimmed.toLowerCase() === "now") return "now";

  const match = ISO_WITH_ZONE.exec(trimmed);
  if (!match) throw invalidTime(field, value);
  const [, year, month, day, hour, minute, second = "0", offsetHours = "0", offsetMinutes = "0"] = match;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const valid =
    calendar.getUTCFullYear() === Number(year) &&
    calendar.getUTCMonth() === Number(month) - 1 &&
    calendar.getUTCDate() === Number(day) &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59 &&
    Number(offsetHours) <= 14 &&
    Number(offsetMinutes) <= 59;
  const millis = Date.parse(trimmed);
  if (!valid || Number.isNaN(millis)) throw invalidTime(field, value);
  return String(Math.floor(millis / 1000));
}

export interface TimeParams {
  departure_time?: string;
  arrival_time?: string;
}

export function toApiTimeParams(input: TimeParams): Record<string, string> {
  if (input.departure_time && input.arrival_time) {
    throw new ToolError("Set either departure_time or arrival_time, not both.", "INVALID_TIME");
  }
  const params: Record<string, string> = {};
  if (input.departure_time) params.departure_time = toApiTime(input.departure_time, "departure_time");
  if (input.arrival_time) params.arrival_time = toApiTime(input.arrival_time, "arrival_time");
  return params;
}
