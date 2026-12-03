import * as z from "zod/v4";

export const ANNOTATIONS = { readOnlyHint: true, openWorldHint: true } as const;

export const MAX_LOCATION_LENGTH = 500;

/** An address or "lat,lng". The API separates locations with "|", so one location must not contain it. */
export const location = z
  .string()
  .trim()
  .min(1)
  .max(MAX_LOCATION_LENGTH)
  .refine((value) => !value.includes("|"), { message: "must not contain '|'" });

export const mode = z.enum(["driving", "walking", "bicycling"]).optional().describe("Travel mode. Default: driving");

/** Each tool describes quality itself: what "fast" changes differs per tool. */
export const quality = z.enum(["accurate", "fast"]).default("accurate");

export const units = z
  .enum(["metric", "imperial"])
  .optional()
  .describe("Units for distance_text. distance_m is always meters. Default: metric");

export const language = z
  .string()
  .trim()
  .min(2)
  .max(10)
  .optional()
  .describe('Language for returned addresses, e.g. "en", "de", "fr", "pt-BR". Default: en');

export const attribution = z.string().describe("Data source credit");

/** API query parameters for the optional mode, units and language inputs. */
export function commonParams(input: { mode?: string; units?: string; language?: string }): Record<string, string> {
  const params: Record<string, string> = {};
  if (input.mode) params.mode = input.mode;
  if (input.units) params.units = input.units;
  // The API uses the code "iw" for Hebrew.
  if (input.language) params.language = /^he(-|$)/i.test(input.language) ? "iw" : input.language;
  return params;
}
