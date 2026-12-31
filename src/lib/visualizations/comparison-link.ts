import { getVisualization } from "./registry.ts";
import { parseSortingInput } from "./sorting.ts";
import type { SortingInput } from "./types";

export function readComparison(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 256) return null;
  const parts = value.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  const left = getVisualization(parts[1]);
  const right = getVisualization(parts[2]);
  const parsed = parseSortingInput(parts[3]);
  if (left?.kind !== "sorting" || right?.kind !== "sorting" || !parsed.ok) return null;
  return { left, right, input: parsed.input };
}

export function comparisonLink(
  currentUrl: string,
  left: string,
  right: string,
  input: SortingInput,
) {
  const url = new URL(currentUrl);
  url.search = "";
  url.hash = "";
  url.searchParams.set("compare", `v1:${left}:${right}:${input.values.join(",")}`);
  return url.href;
}
