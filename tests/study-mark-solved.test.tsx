import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_PLACEMENTS, getProblem } from "@/data/problems";
import {
  defaultEntry,
  ProgressAccessContext,
  type ProgressAccess,
  type ProgressMap,
} from "@/lib/progress-store";
import { loadStudySession, storeStudySession } from "@/lib/study-session";
import { Route } from "@/routes/study";

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    ClientOnly: ({ children }: { children: ReactNode }) => children,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    createFileRoute: () => (options: unknown) => ({
      options,
      useSearch: () => ({}),
    }),
  };
});

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/components/FocusTimer", () => ({
  FocusTimer: () => null,
}));

vi.mock("@/components/ProblemNotes", () => ({
  ProblemNotesDialog: () => null,
}));

const OWNER = "account:test-user";
const firstPlacement = ALL_PLACEMENTS[0];
const secondPlacement = ALL_PLACEMENTS[1];
const firstProblem = getProblem(firstPlacement.problemId)!;
const secondProblem = getProblem(secondPlacement.problemId)!;

function createMockRepository(
  patchImpl: (id: string, changes: Record<string, unknown>) => boolean,
  initialProgress: ProgressMap = {},
) {
  let progress: ProgressMap = initialProgress;
  const listeners = new Set<() => void>();
  let snapshot = { progress };

  function notify() {
    for (const listener of listeners) listener();
  }

  const repository = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    applyRemote: (next: ProgressMap) => {
      progress = next;
      snapshot = { progress };
      notify();
    },
    patch: vi.fn((id: string, changes: Record<string, unknown>) => {
      const accepted = patchImpl(id, changes);
      if (!accepted) return false;
      progress = {
        ...progress,
        [id]: {
          ...defaultEntry(),
          ...progress[id],
          ...changes,
        },
      };
      snapshot = { progress };
      notify();
      return true;
    }),
  };

  return repository as unknown as NonNullable<ProgressAccess["repository"]> & {
    patch: ReturnType<typeof vi.fn>;
    applyRemote: (next: ProgressMap) => void;
  };
}

function renderStudy(repository: NonNullable<ProgressAccess["repository"]>) {
  const StudyPage = Route.options.component!;
  return render(
    <ProgressAccessContext.Provider
      value={{
        owner: OWNER,
        ready: true,
        repository,
      }}
    >
      <StudyPage />
    </ProgressAccessContext.Provider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  storeStudySession(OWNER, {
    version: 1,
    mode: "new",
    items: [
      {
        problemId: firstPlacement.problemId,
        topicSlug: firstPlacement.topicSlug,
        kind: "new",
        status: "queued",
      },
      {
        problemId: secondPlacement.problemId,
        topicSlug: secondPlacement.topicSlug,
        kind: "new",
        status: "queued",
      },
    ],
  });
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("Study Mark solved error handling", () => {
  it("keeps the problem queued on rejection and advances after a successful retry", () => {
    let shouldAccept = false;
    const repository = createMockRepository(() => shouldAccept);

    renderStudy(repository);

    expect(screen.getByRole("heading", { level: 2, name: firstProblem.title })).toBeTruthy();
    expect(screen.getByText("0 of 2 finished")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mark solved" }));

    expect(repository.patch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("Could not mark this problem solved");
    expect(screen.getByRole("heading", { level: 2, name: firstProblem.title })).toBeTruthy();
    expect(screen.getByText("0 of 2 finished")).toBeTruthy();
    expect(loadStudySession(OWNER)?.items.map((item) => item.status)).toEqual(["queued", "queued"]);

    shouldAccept = true;
    fireEvent.click(screen.getByRole("button", { name: "Mark solved" }));

    expect(repository.patch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: secondProblem.title })).toBeTruthy();
    expect(screen.getByText("1 of 2 finished")).toBeTruthy();
    expect(loadStudySession(OWNER)?.items.map((item) => item.status)).toEqual(["done", "queued"]);
  });

  it("advances immediately when an offline-queued write is accepted", () => {
    const repository = createMockRepository(() => true);

    renderStudy(repository);

    fireEvent.click(screen.getByRole("button", { name: "Mark solved" }));

    expect(repository.patch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: secondProblem.title })).toBeTruthy();
    expect(screen.getByText("1 of 2 finished")).toBeTruthy();
    expect(loadStudySession(OWNER)?.items.map((item) => item.status)).toEqual(["done", "queued"]);
  });

  it("clears a rejected review error when a cross-tab update removes the due revision", () => {
    storeStudySession(OWNER, {
      version: 1,
      mode: "mixed",
      items: [
        {
          problemId: firstPlacement.problemId,
          topicSlug: firstPlacement.topicSlug,
          kind: "revision",
          status: "queued",
        },
        {
          problemId: secondPlacement.problemId,
          topicSlug: secondPlacement.topicSlug,
          kind: "new",
          status: "queued",
        },
      ],
    });
    const repository = createMockRepository(() => false, {
      [firstPlacement.problemId]: { ...defaultEntry(), needsRevision: true },
    });

    renderStudy(repository);

    expect(screen.getByRole("heading", { level: 2, name: firstProblem.title })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Good/i }));

    expect(repository.patch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("Could not save your review");
    expect(screen.getByRole("heading", { level: 2, name: firstProblem.title })).toBeTruthy();

    act(() => {
      repository.applyRemote({
        [firstPlacement.problemId]: { ...defaultEntry(), needsRevision: false },
      });
    });

    expect(screen.getByRole("heading", { level: 2, name: secondProblem.title })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => {
      repository.applyRemote({
        [firstPlacement.problemId]: { ...defaultEntry(), needsRevision: true },
      });
    });

    expect(screen.getByRole("heading", { level: 2, name: firstProblem.title })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
