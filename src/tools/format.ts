import type { Pair } from "./pair.js";

/** Rows of the text table; structuredContent always carries every pair. */
const MAX_TABLE_ROWS = 25;
const MAX_NAMED_GAPS = 10;

export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined) return "—";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/**
 * The API's duration is the usual travel time, not a time without traffic: the time at the requested
 * hour can be shorter when traffic is lighter than usual.
 */
export function describePair(pair: Pair): string {
  if (pair.status !== "OK") return `no route (${pair.status})`;
  const distance = pair.distance_text ?? "—";
  if (pair.duration_in_traffic_s === undefined) return `${distance}, ${formatDuration(pair.duration_s)}`;
  return (
    `${distance}, ${formatDuration(pair.duration_in_traffic_s)} at the requested time with expected traffic ` +
    `(usual: ${formatDuration(pair.duration_s)})`
  );
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\s+/g, " ");
}

export function pairsTable(pairs: Pair[]): string {
  const lines = [
    "| # | Origin | Destination | Distance | Usual time | At requested time | Status |",
    "|---|---|---|---|---|---|---|",
  ];
  pairs.slice(0, MAX_TABLE_ROWS).forEach((pair, index) => {
    lines.push(
      `| ${index + 1} | ${cell(pair.origin)} | ${cell(pair.destination)} | ${pair.distance_text ?? "—"} | ` +
        `${formatDuration(pair.duration_s)} | ${formatDuration(pair.duration_in_traffic_s)} | ${pair.status} |`,
    );
  });
  if (pairs.length > MAX_TABLE_ROWS) {
    lines.push("", `Showing ${MAX_TABLE_ROWS} of ${pairs.length} pairs; all pairs are in structuredContent.pairs.`);
  }
  return lines.join("\n");
}

/** "Origins: 1. input → resolved; ...", capped like the table. */
function resolvedSide(label: string, inputs: string[], resolved: string[], field: string): string {
  const shown = inputs
    .slice(0, MAX_TABLE_ROWS)
    .map((input, index) => {
      const address = resolved[index] ?? input;
      return `${index + 1}. ${input.replace(/\s+/g, " ")} → ${address.replace(/\s+/g, " ")}`;
    })
    .join("; ");
  const more =
    inputs.length > MAX_TABLE_ROWS ? `; ${inputs.length - MAX_TABLE_ROWS} more in structuredContent.${field}` : "";
  return `${label}: ${shown}${more}`;
}

/** One line per side: "input → resolved address". */
export function resolvedLines(
  origins: string[],
  originAddresses: string[],
  destinations: string[],
  destinationAddresses: string[],
): string {
  return [
    "Resolved addresses:",
    resolvedSide("Origins", origins, originAddresses, "origin_addresses"),
    resolvedSide("Destinations", destinations, destinationAddresses, "destination_addresses"),
  ].join("\n");
}

/**
 * Describes what could not be routed: origins with no route to any destination, destinations
 * unreachable from every origin, and remaining individual failed pairs. Empty when all routes exist.
 * `pairs` holds one entry per origin/destination pair in origin-major order.
 */
export function routingGaps(origins: string[], destinations: string[], pairs: Pair[]): string {
  const failed = (i: number, j: number) => pairs[i * destinations.length + j]!.status !== "OK";
  const failedRows = new Set(origins.flatMap((_, i) => (destinations.every((_, j) => failed(i, j)) ? [i] : [])));
  const failedCols = new Set(destinations.flatMap((_, j) => (origins.every((_, i) => failed(i, j)) ? [j] : [])));
  const gaps = [
    ...[...failedRows].map((i) => `origin "${origins[i]}"`),
    ...[...failedCols].map((j) => `destination "${destinations[j]}"`),
  ];
  origins.forEach((origin, i) => {
    if (failedRows.has(i)) return;
    destinations.forEach((destination, j) => {
      const { status } = pairs[i * destinations.length + j]!;
      if (status !== "OK" && !failedCols.has(j)) gaps.push(`"${origin}" → "${destination}" (${status})`);
    });
  });
  if (gaps.length <= MAX_NAMED_GAPS) return gaps.join(", ");
  return `${gaps.slice(0, MAX_NAMED_GAPS).join(", ")} and ${gaps.length - MAX_NAMED_GAPS} more (see pairs[].status)`;
}
