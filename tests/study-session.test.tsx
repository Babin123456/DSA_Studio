import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, act, render, screen, fireEvent } from "@testing-library/react";
import { ALL_PLACEMENTS, getProblem } from "@/data/problems";
import { defaultEntry } from "@/lib/progress-store";
import {
  buildStudyPlan,
  loadStudySession,
  parseStudySession,
  studySessionKey,
  type StudyOptions,
  type StudySession,
} from "@/lib/study-session";
import { useStudySession } from "@/hooks/use-study-session";
import { toProgressRecord } from "@/lib/progress/progress.types";
import type { ProgressMap } from "@/lib/progress-store";
import { Route } from "@/routes/study";

const view = vi.hoisted(() => ({
  access: { owner: "guest", ready: true },
  progress: {} as Record<string, unknown>,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
    createFileRoute: () => (options: unknown) => ({ options, useSearch: () => ({}) }),
  };
});
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/progress-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/progress-store")>();
  return {
    ...actual,
    useProgressAccess: () => view.access,
    useProgress: () => view.progress,
    useProgressActions: () => ({
      flagForRevision: () => true,
      markCompleted: () => {},
      markReviewed: () => true,
    }),
  };
});

const options: StudyOptions = { mode: "mixed", topic: "all", difficulty: "all", size: 5 };

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  view.progress = {};
  view.access.owner = "guest";
});

describe("buildStudyPlan", () => {
  it("alternates old revision work with fresh problems and excludes solved entries", () => {
    const fresh = buildStudyPlan({ ...options, mode: "new", size: 3 }, {});
    const progress = {
      [fresh[0].problemId]: { ...defaultEntry(), completed: true },
      "gfg-bfs": {
        ...defaultEntry(),
        completed: true,
        needsRevision: true,
        lastRevisedAt: "2025-01-02T00:00:00Z",
      },
      "gfg-dfs": { ...defaultEntry(), needsRevision: true },
    };
    const plan = buildStudyPlan(options, progress);
    expect(plan.map((item) => item.kind)).toEqual(["revision", "new", "revision", "new", "new"]);
    expect(plan[0].problemId).toBe("gfg-dfs");
    expect(plan[2].problemId).toBe("gfg-bfs");
    expect(plan.some((item) => item.problemId === fresh[0].problemId)).toBe(false);
    expect(new Set(plan.map((item) => item.problemId)).size).toBe(plan.length);
  });

  it("respects the chosen topic, difficulty, size and revision-only empty state", () => {
    const task = { ...options, topic: "sorting", difficulty: "Easy", size: 3 } as const;
    const plan = buildStudyPlan(task, {});
    expect(plan).toHaveLength(3);
    expect(
      plan.every(
        (item) => item.topicSlug === "sorting" && getProblem(item.problemId)?.difficulty === "Easy",
      ),
    ).toBe(true);
    expect(buildStudyPlan({ ...task, mode: "revision" }, {})).toEqual([]);
  });
});

describe("persisted study sessions", () => {
  it("recovers valid items from old queues and ignores malformed or duplicated entries", () => {
    const { problemId, topicSlug } = ALL_PLACEMENTS[0];
    const item = { problemId, topicSlug, kind: "new", status: "done" } as const;
    expect(parseStudySession("broken")).toBeNull();
    expect(
      parseStudySession(JSON.stringify({ version: 2, mode: "new", items: [item] })),
    ).toBeNull();
    expect(
      parseStudySession(
        JSON.stringify({
          version: 1,
          mode: "new",
          items: [item, { ...item, problemId: "missing-problem" }, item],
        }),
      )?.items,
    ).toEqual([item]);
  });

  it("resumes a session after remount, separates account queues and clears on end", () => {
    const session: StudySession = { version: 1, mode: "new", items: buildStudyPlan(options, {}) };
    const first = renderHook(() => useStudySession("guest"));
    act(() => first.result.current.save(session));
    first.unmount();

    const account = renderHook(() => useStudySession("account:test-user"));
    expect(account.result.current.session).toBeNull();
    const guest = renderHook(() => useStudySession("guest"));
    expect(guest.result.current.session).toEqual(session);
    act(() => guest.result.current.save(null));
    expect(sessionStorage.getItem(studySessionKey("guest"))).toBeNull();
  });
});

const marked = (extra = {}) => ({ ...defaultEntry(), bookmarked: true, ...extra });
const fresh = () => buildStudyPlan({ ...options, mode: "new", size: 8 }, {});
const ids = (items: { problemId: string }[]) => items.map((item) => item.problemId).sort();

describe("bookmarked only sessions", () => {
  const only = { ...options, size: 8, bookmarkedOnly: true } as const;

  function mixedProgress(): ProgressMap {
    const [newMarked, plain, solved, due, later, duePlain] = ids(fresh());
    return {
      [newMarked]: marked(),
      [plain]: defaultEntry(),
      [solved]: marked({ completed: true }),
      [due]: marked({ needsRevision: true, nextReviewAt: "2025-01-01" }),
      [later]: marked({ needsRevision: true, nextReviewAt: "2999-01-01" }),
      [duePlain]: { ...defaultEntry(), needsRevision: true, nextReviewAt: "2025-01-01" },
    };
  }

  it("keeps the eligibility rules in new, revision and mixed sessions", () => {
    const [newMarked, , , due] = ids(fresh());
    const progress = mixedProgress();
    expect(ids(buildStudyPlan({ ...only, mode: "new" }, progress))).toEqual([newMarked]);
    expect(ids(buildStudyPlan({ ...only, mode: "revision" }, progress))).toEqual([due]);
    expect(ids(buildStudyPlan(only, progress))).toEqual([newMarked, due].sort());
    expect(buildStudyPlan({ ...only, bookmarkedOnly: false }, progress)).toHaveLength(8);
  });

  it("combines with topic, difficulty and queue size", () => {
    const sorting = buildStudyPlan(
      { ...options, mode: "new", topic: "sorting", difficulty: "Easy", size: 5 },
      {},
    );
    const elsewhere = ALL_PLACEMENTS.find(
      (place) =>
        place.topicSlug !== "sorting" && getProblem(place.problemId)?.difficulty === "Easy",
    )!;
    const progress = Object.fromEntries(
      [...sorting.map((item) => item.problemId), elsewhere.problemId].map((id) => [id, marked()]),
    );
    const task = { ...only, topic: "sorting", difficulty: "Easy", size: 3 } as const;
    const plan = buildStudyPlan(task, progress);
    expect(plan).toHaveLength(3);
    expect(plan.every((item) => item.topicSlug === "sorting")).toBe(true);
    expect(plan.every((item) => progress[item.problemId])).toBe(true);
    expect(buildStudyPlan({ ...task, difficulty: "Hard" }, progress)).toEqual([]);
  });

  it("lists a bookmarked problem from several topics once, under the chosen topic", () => {
    const shared = ALL_PLACEMENTS.find((place) =>
      ALL_PLACEMENTS.some(
        (other) => other.problemId === place.problemId && other.topicSlug !== place.topicSlug,
      ),
    )!;
    expect(shared).toBeDefined();
    const progress = { [shared.problemId]: marked() };
    expect(buildStudyPlan(only, progress)).toHaveLength(1);
    for (const place of ALL_PLACEMENTS.filter((other) => other.problemId === shared.problemId)) {
      const plan = buildStudyPlan({ ...only, topic: place.topicSlug }, progress);
      expect(plan).toEqual([
        { problemId: shared.problemId, topicSlug: place.topicSlug, kind: "new", status: "queued" },
      ]);
    }
  });

  it("reads bookmarks from signed-in progress rows", () => {
    const [first, second] = ids(fresh());
    const row = {
      completed: false,
      needs_revision: false,
      notes: "",
      whiteboard: "",
      completed_at: null,
      last_revised_at: null,
    };
    const progress = Object.fromEntries(
      [
        toProgressRecord({ ...row, problem_id: first, bookmarked: true }),
        toProgressRecord({ ...row, problem_id: second, bookmarked: false }),
      ].map((record) => [record.problemId, record.entry]),
    );
    expect(ids(buildStudyPlan(only, progress))).toEqual([first]);
  });

  it("excludes unbookmarked revision problems when bookmarkedOnly is true", () => {
    const fresh = buildStudyPlan({ ...options, mode: "new", size: 3 }, {});
    const progress = {
      [fresh[0].problemId]: { ...defaultEntry(), completed: true },
      "gfg-bfs": {
        ...defaultEntry(),
        completed: true,
        needsRevision: true,
        bookmarked: false,
        lastRevisedAt: "2025-01-02T00:00:00Z",
      },
      "gfg-dfs": {
        ...defaultEntry(),
        needsRevision: true,
        bookmarked: true,
      },
    };
    const plan = buildStudyPlan({ ...options, bookmarkedOnly: true }, progress, "2026-12-30");
    expect(plan.map((item) => item.problemId)).not.toContain("gfg-bfs");
    expect(plan.map((item) => item.problemId)).toContain("gfg-dfs");
  });

  it("includes bookmarked revision problems only when due", () => {
    const today = "2026-12-30";
    const dueProgress = {
      "gfg-dfs": {
        ...defaultEntry(),
        needsRevision: true,
        bookmarked: true,
        lastRevisedAt: "2025-01-02T00:00:00Z",
      },
    };
    const duePlan = buildStudyPlan({ ...options, bookmarkedOnly: true }, dueProgress, today);
    expect(duePlan.map((item) => item.problemId)).toContain("gfg-dfs");

    const futureProgress = {
      "gfg-dfs": {
        ...defaultEntry(),
        needsRevision: true,
        bookmarked: true,
        lastRevisedAt: "2099-01-01T00:00:00Z",
        nextReviewAt: "2099-01-01",
      },
    };
    const futurePlan = buildStudyPlan({ ...options, bookmarkedOnly: true }, futureProgress, today);
    expect(futurePlan.map((item) => item.problemId)).not.toContain("gfg-dfs");
  });
});

describe("Bookmarked only on the Study page", () => {
  const StudyPage = Route.options.component!;
  const box = () => screen.findByRole("checkbox", { name: "Bookmarked only" });
  const start = () => screen.getByRole("button", { name: "Start session" });

  it.each(["guest", "account:learner"])("previews the queue it starts for %s", async (owner) => {
    view.access.owner = owner;
    const [first, second] = ids(fresh());
    view.progress = { [first]: marked(), [second]: marked() };
    render(<StudyPage />);
    expect(screen.getByText(/5 problems ready/)).toBeDefined();
    fireEvent.click(await box());
    expect(screen.getByText(/2 problems ready/)).toBeDefined();
    const previewed = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(previewed.sort()).toEqual([getProblem(first)!.title, getProblem(second)!.title].sort());
    fireEvent.click(start());
    expect(ids(loadStudySession(owner)!.items)).toEqual([first, second]);
  });

  it("says when nothing has been bookmarked yet", async () => {
    render(<StudyPage />);
    fireEvent.click(await box());
    expect(screen.getByText(/no bookmarked problems yet/i)).toBeDefined();
    expect((start() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await box());
    expect((start() as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ["solved", { completed: true }],
    ["saved for revision but not due", { needsRevision: true, nextReviewAt: "2999-01-01" }],
  ])("says why nothing fits when the only bookmark is %s", async (_name, entry) => {
    const [first] = ids(fresh());
    view.progress = { [first]: marked(entry) };
    render(<StudyPage />);
    fireEvent.click(await box());
    expect(screen.getByText(/no bookmarked problems fit this session/i)).toBeDefined();
    expect(screen.getByText(/saved for revision .*review is due/i)).toBeDefined();
    expect((start() as HTMLButtonElement).disabled).toBe(true);
  });
});
