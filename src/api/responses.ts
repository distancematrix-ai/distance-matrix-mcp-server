import * as z from "zod/v4";

const TextValueSchema = z.object({ text: z.string(), value: z.number() });

const ElementSchema = z.object({
  status: z.string(),
  distance: TextValueSchema.nullish(),
  duration: TextValueSchema.nullish(),
  duration_in_traffic: TextValueSchema.nullish(),
});
export type ApiElement = z.infer<typeof ElementSchema>;

export const DistanceResponseSchema = z.object({
  status: z.string(),
  error_message: z.string().nullish(),
  origin_addresses: z.array(z.string()).nullish(),
  destination_addresses: z.array(z.string()).nullish(),
  rows: z.array(z.object({ elements: z.array(ElementSchema) })).nullish(),
});
export type DistanceResponse = z.infer<typeof DistanceResponseSchema>;

const GeocodeResultSchema = z.object({
  formatted_address: z.string().nullish(),
  geometry: z.object({
    location: z.object({ lat: z.number(), lng: z.number() }),
  }),
  types: z.array(z.string()).nullish(),
});

// The Distancematrix.ai geocoder returns its list under "result".
export const GeocodeResponseSchema = z.object({
  status: z.string(),
  error_message: z.string().nullish(),
  result: z.array(GeocodeResultSchema).nullish(),
});
export type GeocodeResponse = z.infer<typeof GeocodeResponseSchema>;
