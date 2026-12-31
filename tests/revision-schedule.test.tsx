import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReviewRatings } from "@/components/ReviewRatings";
import { useReviewDay } from "@/hooks/use-review-day";
import { isDue, rateRevision, reviewDay, setRevision } from "@/lib/revision-schedule";
import {
  defaultEntry,
  progressExportSchema,
  useProgressActions,
  useProgress,
} from "@/lib/progress-store";
import { buildStudyPlan } from "@/lib/study-session";
import { createProgressCache } from "@/lib/progress/progress-cache";
import { createOfflineQueue } from "@/lib/progress/offline-queue";
import { toDatabasePatch, toProgressRecord } from "@/lib/progress/progress.types";

const now = new Date(2026, 11, 31, 23, 59, 59);
const user = "00000000-0000-4000-8000-000000000064";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

it("schedules tomorrow by local calendar date and treats legacy flags as due", () => {
  const entry = setRevision(true, now);
  expect(entry.nextReviewAt).toBe("2027-01-01");
  expect(isDue(entry, reviewDay(now))).toBe(false);
  expect(isDue(entry, "2027-01-01")).toBe(true);
  expect(isDue(entry, "2027-01-02")).toBe(true);
  expect(isDue({ needsRevision: true }, "2027-01-01")).toBe(true);
  expect(isDue(setRevision(false), "2027-01-01")).toBe(false);
  expect(reviewDay(new Date(2028, 1, 28), 1)).toBe("2028-02-29");
});

it("refreshes the due day while the page stays open", () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { result } = renderHook(useReviewDay);
  expect(result.current).toBe("2026-12-31");
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current).toBe("2027-01-01");
});

it.each([
  ["Again", 1, 2.3],
  ["Hard", 12, 2.35],
  ["Good", 25, 2.5],
  ["Easy", 33, 2.65],
] as const)("reschedules %s from the review day", (rating, interval, easeFactor) => {
  expect(rateRevision({ interval: 10, easeFactor: 2.5 }, rating, now)).toEqual({
    needsRevision: true,
    lastRevisedAt: now.toISOString(),
    nextReviewAt: reviewDay(now, interval),
    interval,
    easeFactor,
  });
});

it("bounds ease and interval across repeated reviews", () => {
  expect(rateRevision({ easeFactor: 1.3 }, "Again", now).easeFactor).toBe(1.3);
  expect(rateRevision({ easeFactor: 3, interval: 3650 }, "Easy", now)).toMatchObject({
    interval: 3650,
    easeFactor: 3,
  });
});

it("excludes future flags even from new and mixed plans and schedules overdue work first", () => {
  const progress = {
    "gfg-dfs": { ...defaultEntry(), ...setRevision(true, now) },
    "gfg-bfs": { ...defaultEntry(), ...setRevision(true, now), nextReviewAt: "2026-12-30" },
  };
  const options = { topic: "graphs", difficulty: "all", size: 8 } as const;
  for (const mode of ["new", "mixed", "revision"] as const) {
    const plan = buildStudyPlan({ ...options, mode }, progress, "2026-12-31");
    expect(plan.some((item) => item.problemId === "gfg-dfs")).toBe(false);
  }
  expect(
    buildStudyPlan({ ...options, mode: "revision" }, progress, "2027-01-01").map(
      (item) => item.problemId,
    ),
  ).toEqual(["gfg-bfs", "gfg-dfs"]);
});

it("keeps the schedule through backup, cache, offline queue and database mapping", () => {
  const patch = rateRevision({}, "Good", now);
  const entry = { ...defaultEntry(), ...patch, notes: "keep" };
  const backup = progressExportSchema.parse({ version: 1, progress: { item: entry } });
  expect(backup.progress.item).toEqual(entry);
  const cache = createProgressCache(user, localStorage);
  cache.write(backup.progress);
  expect(cache.read()?.progress.item).toEqual(entry);
  const queue = createOfflineQueue(user, localStorage);
  queue.enqueuePatch("item", patch);
  expect(createOfflineQueue(user, localStorage).read()[0]).toMatchObject({ patch });
  expect(
    toProgressRecord({
      problem_id: "item",
      completed: false,
      bookmarked: false,
      needs_revision: true,
      notes: "keep",
      whiteboard: "",
      completed_at: null,
      last_revised_at: null,
      ...toDatabasePatch(patch),
    }).entry,
  ).toEqual(entry);
  expect(toDatabasePatch({ nextReviewAt: null })).toEqual({ next_review_at: null });
  expect(toDatabasePatch({ notes: "change" })).toEqual({ notes: "change" });
});

it("rejects invalid schedule values in both imports and cloud patches", () => {
  const queue = createOfflineQueue(user, localStorage);
  for (const patch of [
    { interval: 0 },
    { interval: 1.5 },
    { easeFactor: 4 },
    { nextReviewAt: "2027-02-29" },
  ]) {
    expect(() => queue.enqueuePatch("item", patch)).toThrow();
    expect(
      progressExportSchema.safeParse({
        version: 1,
        progress: { item: { ...defaultEntry(), ...patch } },
      }).success,
    ).toBe(false);
  }
});

it("keeps a rated problem scheduled and preserves its last review when unflagged", () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { result } = renderHook(() => ({ actions: useProgressActions(), progress: useProgress() }));
  act(() => result.current.actions.toggleNeedsRevision("item"));
  expect(result.current.progress.item.nextReviewAt).toBe("2027-01-01");
  vi.setSystemTime(new Date(2027, 0, 1));
  act(() => {
    result.current.actions.markReviewed("item", "Good");
  });
  const reviewed = result.current.progress.item;
  expect(reviewed.nextReviewAt).toBe("2027-01-04");
  expect(reviewed.needsRevision).toBe(true);
  act(() => result.current.actions.toggleNeedsRevision("item"));
  expect(result.current.progress.item).toMatchObject({
    needsRevision: false,
    nextReviewAt: null,
    lastRevisedAt: reviewed.lastRevisedAt,
  });
});

it("previews each interval and passes the selected rating", () => {
  const onRate = vi.fn();
  render(<ReviewRatings title="Two Sum" disabled={false} onRate={onRate} />);
  expect(screen.getAllByRole("button")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: /Good In 3 days/ }));
  expect(onRate).toHaveBeenCalledWith("Good");
});
