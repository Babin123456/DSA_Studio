export function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

// Backups use the learner's local day. Activity and telemetry use UTC days.
export function dayKey(date: Date, zone: "local" | "utc" = "local"): string {
  if (zone === "utc") return date.toISOString().slice(0, 10);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}
