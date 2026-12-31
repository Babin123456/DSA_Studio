import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/_authenticated.sheets";
import { deleteSheet } from "@/lib/sheets.functions";

const OWNER = "00000000-0000-4000-8000-000000000101";
const ID = "10000000-0000-4000-8000-000000000101";
const VERSION = "2026-12-08T12:00:00+00:00";

interface Row {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  draft_content: { problemIds: string[] };
  updated_at: string;
  published_at: string | null;
}

const db = vi.hoisted(() => ({
  rows: [] as unknown[],
  failure: null as { message: string } | null,
  gate: null as Promise<void> | null,
  userId: "",
  deletes: 0,
}));

// A small stand-in for the PostgREST builder that applies the filters it is given.
vi.mock("@/lib/auth/auth.middleware", () => ({ authMiddleware: {} }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@tanstack/react-start", () => {
  function from() {
    const filters: [string, unknown][] = [];
    let deleting = false;
    async function run() {
      await db.gate;
      if (db.failure) return { data: null, error: db.failure };
      const matches = (db.rows as Record<string, unknown>[]).filter((row) =>
        filters.every(([key, value]) => row[key] === value),
      );
      if (deleting) db.deletes++;
      if (deleting) db.rows = db.rows.filter((row) => !matches.includes(row as never));
      return { data: matches, error: null };
    }
    const query = {
      select: () => query,
      delete: () => ((deleting = true), query),
      eq: (key: string, value: unknown) => (filters.push([key, value]), query),
      order: run,
      maybeSingle: async () => {
        const { data, error } = await run();
        return { data: data?.[0] ?? null, error };
      },
    };
    return query;
  }
  return {
    createServerFn: () => {
      let parse = (input: unknown) => input;
      const builder = {
        middleware: () => builder,
        validator: (schema: { parse: typeof parse }) => (
          (parse = (input) => schema.parse(input)),
          builder
        ),
        handler: (handler: (args: unknown) => unknown) => async (input?: { data: unknown }) =>
          handler({
            data: parse(input?.data),
            context: { user: { id: db.userId }, supabase: { from } },
          }),
      };
      return builder;
    },
  };
});
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}));

function row(overrides: Partial<Row> = {}): Row {
  return {
    id: ID,
    owner_id: OWNER,
    title: "Graph practice",
    description: "",
    draft_content: { problemIds: ["gfg-dfs"] },
    updated_at: VERSION,
    published_at: null,
    ...overrides,
  };
}

async function openSheets() {
  const root = createRootRoute();
  const layout = createRoute({
    getParentRoute: () => root,
    id: "_authenticated",
    beforeLoad: () => ({ user: { id: OWNER } }),
  });
  const sheets = Route.update({
    id: "/sheets",
    path: "/sheets",
    getParentRoute: () => layout,
  } as never);
  const other = createRoute({
    getParentRoute: () => root,
    path: "/other",
    component: () => <p>Other page</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([layout.addChildren([sheets as never]), other]),
    history: createMemoryHistory({ initialEntries: ["/sheets"] }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "My Sheets" });
  return router;
}

function askToDelete() {
  fireEvent.click(screen.getByRole("button", { name: "Delete sheet" }));
  return screen.getByRole("alertdialog");
}

beforeEach(() => {
  window.scrollTo = vi.fn() as never;
  db.rows = [row()];
  db.failure = null;
  db.gate = null;
  db.userId = OWNER;
  db.deletes = 0;
});
afterEach(cleanup);

describe("delete a sheet", () => {
  it("deletes a draft only after a confirmation that names it", async () => {
    await openSheets();
    let dialog = askToDelete();
    expect(within(dialog).getByRole("heading").textContent).toBe("Delete “Graph practice”?");
    expect(dialog.textContent).toContain("no active share link");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep sheet" }));
    expect(db.rows).toHaveLength(1);

    dialog = askToDelete();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete sheet" }));
    const notice = await screen.findByText("Deleted “Graph practice”.");
    expect(db.rows).toHaveLength(0);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "New sheet" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(notice));
  });

  it("explains that a published link stops working and selects the next sheet", async () => {
    db.rows = [
      row({ published_at: VERSION }),
      row({ id: "10000000-0000-4000-8000-000000000102", title: "Trees" }),
    ];
    await openSheets();
    const dialog = askToDelete();
    expect(dialog.textContent).toContain("share link will stop working");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete sheet" }));
    await screen.findByText("Deleted “Graph practice”.");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Trees");
  });

  it("keeps the sheet selected after a failure and lets the owner retry", async () => {
    await openSheets();
    db.failure = { message: "offline" };
    const dialog = askToDelete();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete sheet" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("Try again");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Graph practice");

    db.failure = null;
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete sheet" }));
    await screen.findByText("Deleted “Graph practice”.");
  });

  it("ignores repeat clicks and Escape while a deletion is running", async () => {
    await openSheets();
    let release = () => {};
    db.gate = new Promise((resolve) => (release = resolve));
    const dialog = askToDelete();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete sheet" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Deleting…" }));
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBe(dialog);
    await act(async () => release());
    await screen.findByText("Deleted “Graph practice”.");
    expect(db.deletes).toBe(1);
  });

  it("moves focus to the outcome again when two sheets share a title", async () => {
    db.rows = [row(), row({ id: "10000000-0000-4000-8000-000000000102" })];
    await openSheets();
    for (const left of [1, 0]) {
      const trigger = screen.getByRole("button", { name: "Delete sheet" });
      trigger.focus();
      fireEvent.click(within(askToDelete()).getByRole("button", { name: "Delete sheet" }));
      await waitFor(() => expect(db.rows).toHaveLength(left));
      await waitFor(() =>
        expect(document.activeElement?.textContent).toBe("Deleted “Graph practice”."),
      );
    }
  });

  it("does not bring a deleted sheet back when returning to the page", async () => {
    const router = await openSheets();
    fireEvent.click(within(askToDelete()).getByRole("button", { name: "Delete sheet" }));
    await screen.findByText("Deleted “Graph practice”.");
    await act(() => router.navigate({ to: "/other" as never }));
    await screen.findByText("Other page");
    await act(() => router.navigate({ to: "/sheets" as never }));
    await screen.findByRole("heading", { name: "My Sheets" });
    expect(screen.queryByText("Graph practice")).toBeNull();
  });

  it("rejects another account and an outdated version", async () => {
    db.userId = "00000000-0000-4000-8000-000000000102";
    await expect(deleteSheet({ data: { id: ID, updatedAt: VERSION } })).rejects.toThrow("Reload");
    db.userId = OWNER;
    await expect(
      deleteSheet({ data: { id: ID, updatedAt: "2026-12-07T12:00:00+00:00" } }),
    ).rejects.toThrow("Reload");
    expect(db.rows).toHaveLength(1);
  });
});

describe("sheet unsaved changes", () => {
  it("allows navigation when the title is restored to its saved value", async () => {
    await openSheets();

    const confirm = vi.spyOn(window, "confirm");

    const title = screen.getByLabelText("Title");

    fireEvent.change(title, { target: { value: "Changed title" } });
    fireEvent.change(title, { target: { value: "Graph practice" } });

    fireEvent.click(screen.getByRole("button", { name: "New sheet" }));

    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "New sheet" })).toBeTruthy();

    confirm.mockRestore();
  });

  it("prompts for a genuine edit and keeps the edit when navigation is cancelled", async () => {
    await openSheets();

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    const title = screen.getByLabelText("Title");

    fireEvent.change(title, { target: { value: "Updated graph practice" } });
    fireEvent.click(screen.getByRole("button", { name: "New sheet" }));

    expect(confirm).toHaveBeenCalledWith("Discard unsaved changes to this draft?");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(
      "Updated graph practice",
    );
    expect(screen.getByRole("heading", { name: "Edit draft" })).toBeTruthy();

    confirm.mockRestore();
  });
  it("allows navigation when the problem order is restored", async () => {
    db.rows = [
      row({
        draft_content: {
          problemIds: ["gfg-dfs", "gfg-bfs"],
        },
      }),
    ];

    await openSheets();

    const confirm = vi.spyOn(window, "confirm");

    const moveLater = screen
      .getAllByRole("button", { name: /^Move .* later$/ })
      .find((button) => !button.hasAttribute("disabled"));

    expect(moveLater).toBeTruthy();

    const problemName = moveLater!
      .getAttribute("aria-label")!
      .replace(/^Move /, "")
      .replace(/ later$/, "");

    fireEvent.click(moveLater!);

    fireEvent.click(
      screen.getByRole("button", {
        name: `Move ${problemName} earlier`,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "New sheet" }));

    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "New sheet" })).toBeTruthy();

    confirm.mockRestore();
  });
});
