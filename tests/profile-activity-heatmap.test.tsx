import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ActivityHeatmap } from "@/components/profile/ActivityHeatmap";
import {
  buildUtcHeatmapGrid,
  getActivityLevel,
  normalizeUtcActivityMap,
  sanitizePublicProfilePayload,
} from "@/lib/profile-activity";

afterEach(() => {
  cleanup();
});

describe("normalizeUtcActivityMap", () => {
  it("keeps valid UTC YYYY-MM-DD keys with positive integer counts", () => {
    const result = normalizeUtcActivityMap({
      "2026-12-10": 3,
      "2026-12-11": 1.8,
      "2026-12-12": 0,
      "2026-12-13": -2,
      "not-a-date": 5,
      "2026-12-14": "4",
    });
    expect(result).toEqual({
      "2026-12-10": 3,
      "2026-12-11": 1,
    });
  });

  it("returns empty object for non-object inputs", () => {
    expect(normalizeUtcActivityMap(null)).toEqual({});
    expect(normalizeUtcActivityMap([])).toEqual({});
    expect(normalizeUtcActivityMap("bad")).toEqual({});
  });
});

describe("buildUtcHeatmapGrid", () => {
  it("places counts on exact UTC dates regardless of local timezone", () => {
    const ref = new Date("2026-12-14T23:30:00Z");
    const grid = buildUtcHeatmapGrid({ "2026-12-14": 4, "2026-12-13": 1 }, ref, 4);
    const flat = grid.flat();

    const dec14 = flat.find((c) => c.date === "2026-12-14");
    const dec13 = flat.find((c) => c.date === "2026-12-13");
    expect(dec14).toBeDefined();
    expect(dec14?.count).toBe(4);
    expect(dec14?.level).toBe(getActivityLevel(4));
    expect(dec13?.count).toBe(1);
    expect(dec13?.level).toBe(1);
  });
});

describe("sanitizePublicProfilePayload", () => {
  it("preserves aggregate daily counts and strips private progress, notes, and bookmarks", () => {
    const sanitized = sanitizePublicProfilePayload({
      profile_id: "user-123",
      username: "alice",
      display_name: "Alice",
      avatar_url: null,
      activity: { "2026-12-14": 2 },
      solved: 42,
      active_days: 12,
      current_streak: 3,
      longest_streak: 7,
      followers: 5,
      following: false,
      mine: false,
      notes: { "two-sum": "secret note" },
      bookmarks: ["two-sum"],
      progress: { "two-sum": { completed: true } },
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized?.activity).toEqual({ "2026-12-14": 2 });
    expect("notes" in (sanitized as object)).toBe(false);
    expect("bookmarks" in (sanitized as object)).toBe(false);
    expect("progress" in (sanitized as object)).toBe(false);
  });
});

describe("ActivityHeatmap component", () => {
  it("preserves month labels and solve-count markup from main", () => {
    const today = new Date().toISOString().slice(0, 10);
    render(<ActivityHeatmap activity={{ [today]: 5 }} />);

    expect(screen.getByText(/problems solved in the last 52 weeks/i)).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy();
    expect(screen.getByTitle(`5 solved on ${today}`)).toBeTruthy();
  });

  it("handles missing activity without crashing", () => {
    render(<ActivityHeatmap activity={undefined as unknown as Record<string, number>} />);
    expect(screen.getByText(/problems solved in the last 52 weeks/i)).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();
  });
});
