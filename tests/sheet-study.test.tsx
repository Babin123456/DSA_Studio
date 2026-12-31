import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/_authenticated.sheets";
import { loadStudySession, storeStudySession } from "@/lib/study-session";

const { navigate, access } = vi.hoisted(() => ({
  navigate: vi.fn(),
  access: { owner: "account:owner", ready: true },
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => navigate,
    createFileRoute: () => (options: unknown) => ({
      options,
      useRouteContext: () => ({ user: { id: "owner" } }),
      useLoaderData: () => [
        {
          id: "sheet",
          title: "Graph practice",
          description: "",
          problemIds: ["gfg-dfs", "gfg-bfs"],
          updatedAt: "2026-12-08T12:00:00Z",
          publishedAt: null,
        },
      ],
    }),
  };
});

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/sheets.functions", () => ({
  deleteSheet: vi.fn(),
  listSheets: vi.fn(),
  publishSheet: vi.fn(),
  revokeSheet: vi.fn(),
  saveSheet: vi.fn(),
}));
vi.mock("@/lib/progress-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/progress-store")>();
  return {
    ...actual,
    useProgressAccess: () => access,
    useProgress: () => ({ "gfg-dfs": { ...actual.defaultEntry(), completed: true } }),
  };
});

beforeEach(() => {
  navigate.mockReset();
  access.owner = "account:owner";
  access.ready = true;
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("study a private sheet", () => {
  const SheetPage = Route.options.component!;

  it("starts a new queue in saved order and treats solved problems as review", () => {
    render(<SheetPage />);
    fireEvent.click(screen.getByRole("button", { name: "Study this sheet" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/study", search: {} });
    expect(loadStudySession("account:owner")).toMatchObject({
      mode: "sheet",
      sheetTitle: "Graph practice",
      items: [
        { problemId: "gfg-dfs", kind: "revision" },
        { problemId: "gfg-bfs", kind: "new" },
      ],
    });
    expect(loadStudySession("guest")).toBeNull();
  });

  it("prompts before replacing an unfinished queue and guards account changes", () => {
    storeStudySession("account:owner", {
      version: 1,
      mode: "new",
      items: [
        { problemId: "gfg-insertion-sort", topicSlug: "sorting", kind: "new", status: "queued" },
      ],
    });
    const page = render(<SheetPage />);
    fireEvent.click(screen.getByRole("button", { name: "Study this sheet" }));
    let dialog = screen.getByRole("alertdialog");
    expect(loadStudySession("account:owner")?.mode).toBe("new");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep current session" }));
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Study this sheet" }));
    access.owner = "guest";
    page.rerender(<SheetPage />);
    dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Study this sheet" }));
    expect(navigate).not.toHaveBeenCalled();
    expect(loadStudySession("guest")).toBeNull();
    expect(loadStudySession("account:owner")?.mode).toBe("new");
  });
});
