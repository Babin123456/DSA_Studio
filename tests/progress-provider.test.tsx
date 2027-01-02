import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";

import { AuthContext } from "../src/lib/auth/auth-context";

import { ProgressSyncProvider } from "../src/lib/progress/ProgressSyncProvider";

import {
  defaultEntry,
  useProgress,
  useProgressAccess,
  useProgressActions,
} from "../src/lib/progress-store";

import { createOfflineQueue } from "../src/lib/progress/offline-queue";

import type { AuthContextType } from "../src/lib/auth/types";

import type { ProgressEntry } from "../src/lib/progress-store";

import { ALL_PLACEMENTS, getProblem } from "../src/data/problems";

import { loadStudySession } from "../src/lib/study-session";

import { Route as StudyRoute } from "../src/routes/study";

// ==========================================
// MOCK TRANSPORT
// ==========================================

const transport = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  reset: vi.fn(),
}));

vi.mock("../src/lib/progress/progress-transport", () => ({
  supabaseProgressTransport: transport,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => ({}) }),
}));

vi.mock("../src/components/AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}));

const USER_A = "00000000-0000-4000-8000-000000000064";

const USER_B = "00000000-0000-4000-8000-000000000065";

const GUEST_KEY = "dsa-sheet-progress-v1";
const DRAWING = JSON.stringify([{ tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] }]);

const server = new Map<string, Map<string, ProgressEntry>>();

// ==========================================
// MOCK AUTHENTICATION
// ==========================================

function auth(id: string | null): AuthContextType {
  return {
    user: id
      ? ({
          id,
        } as NonNullable<AuthContextType["user"]>)
      : null,

    status: id ? "authenticated" : "unauthenticated",

    error: null,

    isAuthenticated: !!id,

    isLoading: false,

    signInWithOAuth: vi.fn(async () => {}),

    signOut: vi.fn(async () => {}),
  };
}

// ==========================================
// TEST COMPONENT
// ==========================================

function Probe() {
  const progress = useProgress();
  const { ready } = useProgressAccess();
  const actions = useProgressActions();

  return (
    <>
      <a href="/visualizations/bfs">Learn BFS</a>

      <output data-testid="note">{progress["two-sum"]?.notes ?? "empty"}</output>
      <output data-testid="drawing">{progress["two-sum"]?.whiteboard ?? ""}</output>

      <button type="button" disabled={!ready} onClick={() => actions.setNotes("two-sum", "edited")}>
        Edit note
      </button>
      <button
        type="button"
        disabled={!ready}
        onClick={() => void actions.setWhiteboard("two-sum", DRAWING)}
      >
        Save drawing
      </button>
    </>
  );
}

function DraftProbe() {
  const { setNotes } = useProgressActions();

  useEffect(() => {
    return () => {
      setNotes("two-sum", "Private unsaved draft");
    };
  }, [setNotes]);

  return <div>Draft editor</div>;
}

function DraftGate() {
  const { ready, owner } = useProgressAccess();

  return ready ? <DraftProbe key={owner} /> : null;
}
function Tree({ id }: { id: string | null }) {
  return (
    <AuthContext.Provider value={auth(id)}>
      <ProgressSyncProvider>
        <main>
          <Probe />
        </main>
      </ProgressSyncProvider>
    </AuthContext.Provider>
  );
}

// ==========================================
// TEST SETUP
// ==========================================

beforeEach(() => {
  localStorage.clear();

  vi.resetAllMocks();

  server.clear();

  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);

  server.set(
    USER_A,
    new Map([
      [
        "two-sum",
        {
          ...defaultEntry(),
          notes: "private A",
        },
      ],
    ]),
  );

  server.set(
    USER_B,
    new Map([
      [
        "two-sum",
        {
          ...defaultEntry(),
          notes: "private B",
        },
      ],
    ]),
  );

  transport.load.mockImplementation(async (userId: string) => {
    const records = server.get(userId) ?? new Map();

    return Array.from(records, ([problemId, entry]) => ({
      problemId,
      entry: { ...entry },
    }));
  });

  transport.save.mockImplementation(
    async (operation: {
      expectedUserId: string;
      problemId: string;
      patch: Partial<ProgressEntry>;
    }) => {
      const records = server.get(operation.expectedUserId) ?? new Map<string, ProgressEntry>();

      const entry = {
        ...defaultEntry(),

        ...records.get(operation.problemId),

        ...operation.patch,
      };

      records.set(operation.problemId, entry);

      server.set(operation.expectedUserId, records);

      return {
        problemId: operation.problemId,
        entry: { ...entry },
      };
    },
  );

  transport.reset.mockImplementation(async (operation: { expectedUserId: string }) => {
    server.get(operation.expectedUserId)?.clear();
  });

  localStorage.setItem(
    GUEST_KEY,
    JSON.stringify({
      "two-sum": {
        ...defaultEntry(),
        notes: "guest note",
      },
    }),
  );
});

afterEach(() => {
  cleanup();

  vi.restoreAllMocks();
});

// ==========================================
// FRONTEND INTEGRATION TESTS
// ==========================================

describe("authenticated progress integration", () => {
  it("syncs an account drawing and restores it from the server for the same account", async () => {
    const first = render(<Tree id={USER_A} />);
    await waitFor(() => expect(screen.getByTestId("note").textContent).toBe("private A"));
    fireEvent.click(screen.getByRole("button", { name: "Save drawing" }));
    await waitFor(() => expect(server.get(USER_A)?.get("two-sum")?.whiteboard).toBe(DRAWING));
    expect(server.get(USER_B)?.get("two-sum")?.whiteboard).toBe("");
    expect(JSON.parse(localStorage.getItem(GUEST_KEY) ?? "{}")["two-sum"].whiteboard).toBe("");

    first.unmount();
    localStorage.clear();
    render(<Tree id={USER_A} />);
    await waitFor(() => expect(screen.getByTestId("drawing").textContent).toBe(DRAWING));
  });

  it("keeps guest progress local without calling the cloud", async () => {
    render(<Tree id={null} />);

    await waitFor(() => {
      expect(screen.getByTestId("note").textContent).toBe("guest note");
    });

    fireEvent.click(screen.getByText("Edit note"));

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "{}");

      expect(saved["two-sum"].notes).toBe("edited");
    });

    expect(transport.load).not.toHaveBeenCalled();

    expect(transport.save).not.toHaveBeenCalled();
  });

  it("routes authenticated edits to the correct account without modifying guest data", async () => {
    render(<Tree id={USER_A} />);

    expect(screen.getByTestId("note").textContent).toBe("empty");

    expect(
      (
        screen.getByRole("button", {
          name: "Edit note",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    expect(
      screen.getByRole("link", {
        name: "Learn BFS",
      }),
    ).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId("note").textContent).toBe("private A");
    });

    fireEvent.click(screen.getByText("Edit note"));

    expect(screen.getByTestId("note").textContent).toBe("edited");

    await waitFor(() => {
      expect(transport.save).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedUserId: USER_A,

          problemId: "two-sum",

          patch: {
            notes: "edited",
          },
        }),
      );
    });

    expect(server.get(USER_A)?.get("two-sum")?.notes).toBe("edited");

    expect(server.get(USER_B)?.get("two-sum")?.notes).toBe("private B");

    const guest = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "{}");

    expect(guest["two-sum"].notes).toBe("guest note");
  });

  it("removes old account data during account switching and restores guest progress on logout", async () => {
    const view = render(<Tree id={USER_A} />);

    await waitFor(() => {
      expect(screen.getByTestId("note").textContent).toBe("private A");
    });

    view.rerender(<Tree id={USER_B} />);

    expect(screen.queryByText("private A")).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId("note").textContent).toBe("private B");
    });

    view.rerender(<Tree id={null} />);

    expect(screen.queryByText("private B")).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId("note").textContent).toBe("guest note");
    });
  });

  it("does not render a sync banner when initial cloud loading fails", async () => {
    transport.load.mockRejectedValue(new Error("Network unavailable"));

    render(<Tree id={USER_A} />);

    await waitFor(() => {
      expect(
        screen.queryByRole("region", {
          name: "Progress synchronization",
        }),
      ).toBeNull();
    });

    expect(screen.getByTestId("note").textContent).toBe("empty");

    expect(
      (
        screen.getByRole("button", {
          name: "Edit note",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    expect(
      screen.getByRole("link", {
        name: "Learn BFS",
      }),
    ).toBeTruthy();

    expect(
      screen.queryByRole("button", {
        name: "Retry sync",
      }),
    ).toBeNull();

    expect(
      screen.queryByRole("button", {
        name: "Sign out",
      }),
    ).toBeNull();
  });

  it("keeps learning content available when progress loading fails", async () => {
    transport.load.mockRejectedValue(new Error("Progress service unavailable"));

    render(<Tree id={USER_A} />);

    await waitFor(() => {
      expect(
        screen.queryByRole("region", {
          name: "Progress synchronization",
        }),
      ).toBeNull();
    });

    expect(
      screen
        .getByRole("link", {
          name: "Learn BFS",
        })
        .getAttribute("href"),
    ).toBe("/visualizations/bfs");

    const editButton = screen.getByRole("button", { name: "Edit note" }) as HTMLButtonElement;

    expect(editButton.disabled).toBe(true);

    fireEvent.click(editButton);

    expect(transport.save).not.toHaveBeenCalled();

    const guest = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "{}");

    expect(guest["two-sum"].notes).toBe("guest note");
  });

  it("keeps teardown drafts in the original account queue", async () => {
    const view = render(
      <AuthContext.Provider value={auth(USER_A)}>
        <ProgressSyncProvider>
          <main>
            <DraftGate />
          </main>
        </ProgressSyncProvider>
      </AuthContext.Provider>,
    );

    await screen.findByText("Draft editor");

    // Unmount the entire provider while its
    // descendant still owns a private draft.
    view.unmount();

    const accountQueue = createOfflineQueue(USER_A, localStorage);

    expect(accountQueue.read()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          expectedUserId: USER_A,
          problemId: "two-sum",
          patch: {
            notes: "Private unsaved draft",
          },
        }),
      ]),
    );

    const guest = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "{}");

    expect(guest["two-sum"].notes).toBe("guest note");

    const otherAccountQueue = createOfflineQueue(USER_B, localStorage);

    expect(otherAccountQueue.read()).toHaveLength(0);
  });

  it("renders children when progress is not yet ready", async () => {
    // transport.load never resolves â†’ ready stays false
    transport.load.mockReturnValue(new Promise<never>(() => {}));

    render(<Tree id={USER_A} />);

    // Children are rendered immediately
    expect(screen.getByRole("link", { name: "Learn BFS" })).toBeTruthy();

    // Edit button is disabled while not ready
    expect((screen.getByRole("button", { name: "Edit note" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("skips guest migration and stays usable across remounts when localStorage.setItem fails", async () => {
    const emptyUser = "00000000-0000-4000-8000-000000000099";
    server.set(emptyUser, new Map());

    localStorage.setItem(
      GUEST_KEY,
      JSON.stringify({
        "two-sum": {
          ...defaultEntry(),
          completed: true,
          notes: "guest note",
        },
      }),
    );

    const originalSetItem = Storage.prototype.setItem;
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === "dsa-studio:guest-migrated-v1") {
        throw new DOMException("QuotaExceededError", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    try {
      const view = render(<Tree id={emptyUser} />);

      await waitFor(() => {
        expect(
          (screen.getByRole("button", { name: "Edit note" }) as HTMLButtonElement).disabled,
        ).toBe(false);
      });

      expect(screen.getByTestId("note").textContent).toBe("empty");
      expect(transport.save).not.toHaveBeenCalled();
      expect(server.get(emptyUser)?.size).toBe(0);

      view.unmount();
      await transport.reset({ expectedUserId: emptyUser });

      render(<Tree id={emptyUser} />);

      await waitFor(() => {
        expect(transport.load).toHaveBeenCalledTimes(2);
        expect(
          (screen.getByRole("button", { name: "Edit note" }) as HTMLButtonElement).disabled,
        ).toBe(false);
      });

      expect(screen.getByTestId("note").textContent).toBe("empty");
      expect(transport.save).not.toHaveBeenCalled();
      expect(server.get(emptyUser)?.size).toBe(0);
      expect(screen.getByRole("link", { name: "Learn BFS" })).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Edit note" }));

      expect(screen.getByTestId("note").textContent).toBe("edited");

      await waitFor(() => {
        expect(transport.save).toHaveBeenCalledWith(
          expect.objectContaining({
            expectedUserId: emptyUser,
            problemId: "two-sum",
            patch: { notes: "edited" },
          }),
        );
      });
    } finally {
      setItemSpy.mockRestore();
    }
  });
});

describe("bookmarked Study session for a signed-in account", () => {
  it("previews and starts the account's multi-topic bookmark once", async () => {
    const shared = ALL_PLACEMENTS.find((place) =>
      ALL_PLACEMENTS.some(
        (other) => other.problemId === place.problemId && other.topicSlug !== place.topicSlug,
      ),
    )!.problemId;
    const guestOnly = ALL_PLACEMENTS.find((place) => place.problemId !== shared)!.problemId;
    const bookmark = { ...defaultEntry(), bookmarked: true };
    server.get(USER_A)!.set(shared, bookmark);
    localStorage.setItem(GUEST_KEY, JSON.stringify({ [guestOnly]: bookmark }));
    sessionStorage.clear();

    const StudyPage = StudyRoute.options.component!;
    render(
      <AuthContext.Provider value={auth(USER_A)}>
        <ProgressSyncProvider>
          <StudyPage />
        </ProgressSyncProvider>
      </AuthContext.Provider>,
    );
    await screen.findByText(/5 problems ready/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Bookmarked only" }));

    const title = getProblem(shared)!.title;
    expect(screen.getByText(/1 problem ready/)).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([title]);

    fireEvent.click(screen.getByRole("button", { name: "Start session" }));

    const queue = within(screen.getByRole("complementary", { name: "Session queue" }));
    const queued = queue.getAllByRole("listitem");
    expect(queued).toHaveLength(1);
    expect(within(queued[0]).getByText(title)).toBeTruthy();
    expect(loadStudySession(`account:${USER_A}`)?.items.map((item) => item.problemId)).toEqual([
      shared,
    ]);
    expect(loadStudySession("guest")).toBeNull();
  });
});
