const tracePrefix = "v1:";
const maxInputLength = 1024;
const maxLinkLength = 2048;

export function validateSharedTrace(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.startsWith(tracePrefix)) return null;
  const trace = value.slice(tracePrefix.length);
  if (trace.length > maxInputLength) return null;
  if (new URLSearchParams({ trace: value }).toString().length > maxLinkLength) return null;
  return value;
}

export function readSharedTrace(value: string | null | undefined): string | null | undefined {
  return typeof value === "string" ? value.slice(tracePrefix.length) : value;
}

export function createStepLink(currentUrl: string, step: number, trace?: string): string | null {
  const url = new URL(currentUrl);
  url.searchParams.set("step", String(step));
  url.searchParams.delete("trace");
  if (trace !== undefined) {
    const value = tracePrefix + trace;
    if (validateSharedTrace(value) === null) return null;
    url.searchParams.set("trace", value);
  }
  return url.href.length <= maxLinkLength ? url.href : null;
}
