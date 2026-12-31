import { expect, it } from "vitest";
import { dayKey } from "../src/lib/dates";

it("formats local calendar days with zero-padded months and days", () => {
  expect(dayKey(new Date(2026, 0, 2, 0, 1))).toBe("2026-01-02");
  expect(dayKey(new Date(2024, 1, 29, 23, 59))).toBe("2024-02-29");
});

it("keeps activity and telemetry on the UTC calendar across year boundaries", () => {
  expect(dayKey(new Date("2026-01-01T00:15:00+05:30"), "utc")).toBe("2025-12-31");
});
