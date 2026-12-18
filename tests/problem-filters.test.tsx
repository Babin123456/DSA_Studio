import { describe, expect, it } from "vitest";
import { matchesProblemFilters, validateProblemFilters } from "@/lib/problem-filters";
import type { Problem } from "@/data/problems";
import type { ProgressEntry } from "@/lib/progress-store";

const problem: Problem = {
  id: "sample",
  title: "Sample",
  difficulty: "Easy",
  platform: "GFG",
  url: "https://example.test/sample",
};
const progress: ProgressEntry = {
  completed: true,
  bookmarked: true,
  needsRevision: false,
  notes: "",
  whiteboard: "",
  completedAt: null,
  lastRevisedAt: null,
};

describe("problem filters", () => {
  it("retains supported search values and ignores malformed or unrelated values", () => {
    expect(
      validateProblemFilters({ difficulty: "Easy", platform: "GFG", status: "revision" }),
    ).toStrictEqual({ difficulty: "Easy", platform: "GFG", status: "revision" });
    expect(
      validateProblemFilters({
        difficulty: ["Easy"],
        platform: "all",
        status: false,
        topic: "graphs",
      }),
    ).toStrictEqual({});
  });

  it("preserves Revision's Unverified option", () => {
    expect(validateProblemFilters({ difficulty: "Unverified" })).toStrictEqual({});
    expect(validateProblemFilters({ difficulty: "Unverified" }, true)).toStrictEqual({
      difficulty: "Unverified",
    });
  });

  it("requires the same problem to match difficulty, platform and status", () => {
    expect(
      matchesProblemFilters(problem, progress, {
        difficulty: "Easy",
        platform: "GFG",
        status: "solved",
      }),
    ).toBe(true);
    expect(matchesProblemFilters(problem, progress, { platform: "AtCoder" })).toBe(false);
    expect(matchesProblemFilters(problem, progress, { difficulty: "Hard" })).toBe(false);
    expect(matchesProblemFilters(problem, progress, { status: "bookmarked" })).toBe(true);
    expect(matchesProblemFilters(problem, progress, { status: "revision" })).toBe(false);
  });

  it("treats untracked problems as unsolved and never as bookmarked", () => {
    expect(matchesProblemFilters(problem, undefined, { status: "unsolved" })).toBe(true);
    expect(matchesProblemFilters(problem, undefined, { status: "bookmarked" })).toBe(false);
  });
});
