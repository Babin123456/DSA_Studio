import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/_authenticated.sheets";

const OWNER = "00000000-0000-4000-8000-000000000101";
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
  rows: [] as Row[],
}));

vi.mock("@/lib/auth/auth.middleware", () => ({ authMiddleware: {} }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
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
          context: {
            user: { id: OWNER },
            supabase: {
              from: () => ({
                select: () => ({
                  eq: () => ({
                    order: async () => ({ data: db.rows, error: null }),
                  }),
                }),
              }),
            },
          },
        }),
    };
    return builder;
  },
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}));

function row(overrides: Partial<Row>): Row {
  return {
    id: "10000000-0000-4000-8000-000000000101",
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
  const router = createRouter({
    routeTree: root.addChildren([layout.addChildren([sheets as never])]),
    history: createMemoryHistory({ initialEntries: ["/sheets"] }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "My Sheets" });
}

beforeEach(() => {
  window.scrollTo = vi.fn() as never;
  db.rows = [
    row({
      id: "10000000-0000-4000-8000-000000000101",
      title: "Graph practice",
      published_at: null,
    }),
    row({
      id: "10000000-0000-4000-8000-000000000102",
      title: "Dynamic programming",
      published_at: VERSION,
    }),
    row({
      id: "10000000-0000-4000-8000-000000000103",
      title: "Graph trees",
      published_at: VERSION,
    }),
  ];
});

afterEach(cleanup);

describe("My Sheets search and status filters", () => {
  it("filters saved sheet titles without changing the selected draft", async () => {
    await openSheets();
    const sidebar = screen.getByLabelText("Saved sheets");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Graph practice");

    fireEvent.change(within(sidebar).getByLabelText("Search saved sheets"), {
      target: { value: "graph" },
    });

    expect(within(sidebar).getByText("Graph practice")).toBeTruthy();
    expect(within(sidebar).getByText("Graph trees")).toBeTruthy();
    expect(within(sidebar).queryByText("Dynamic programming")).toBeNull();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Graph practice");
  });

  it("filters by All, Published, and Draft and combines status with title search", async () => {
    await openSheets();
    const sidebar = screen.getByLabelText("Saved sheets");

    fireEvent.click(within(sidebar).getByRole("button", { name: "Published" }));
    expect(within(sidebar).queryByText("Graph practice")).toBeNull();
    expect(within(sidebar).getByText("Dynamic programming")).toBeTruthy();
    expect(within(sidebar).getByText("Graph trees")).toBeTruthy();

    fireEvent.change(within(sidebar).getByLabelText("Search saved sheets"), {
      target: { value: "graph" },
    });
    expect(within(sidebar).queryByText("Dynamic programming")).toBeNull();
    expect(within(sidebar).getByText("Graph trees")).toBeTruthy();

    fireEvent.click(within(sidebar).getByRole("button", { name: "Draft" }));
    expect(within(sidebar).getByText("Graph practice")).toBeTruthy();
    expect(within(sidebar).queryByText("Graph trees")).toBeNull();

    fireEvent.click(within(sidebar).getByRole("button", { name: "All" }));
    expect(within(sidebar).getByText("Graph practice")).toBeTruthy();
    expect(within(sidebar).getByText("Graph trees")).toBeTruthy();
  });

  it("shows an empty state and resets both search and status filters", async () => {
    await openSheets();
    const sidebar = screen.getByLabelText("Saved sheets");

    fireEvent.click(within(sidebar).getByRole("button", { name: "Draft" }));
    fireEvent.change(within(sidebar).getByLabelText("Search saved sheets"), {
      target: { value: "dynamic" },
    });

    expect(within(sidebar).getByText("No saved sheets match these filters.")).toBeTruthy();
    fireEvent.click(within(sidebar).getByRole("button", { name: "Reset filters" }));

    expect((within(sidebar).getByLabelText("Search saved sheets") as HTMLInputElement).value).toBe(
      "",
    );
    expect(within(sidebar).getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(within(sidebar).getByText("Graph practice")).toBeTruthy();
    expect(within(sidebar).getByText("Dynamic programming")).toBeTruthy();
    expect(within(sidebar).getByText("Graph trees")).toBeTruthy();
  });

  it("keeps the open editor and unsaved changes when the active sheet is filtered out", async () => {
    await openSheets();
    const sidebar = screen.getByLabelText("Saved sheets");
    const titleInput = screen.getByLabelText("Title") as HTMLInputElement;

    fireEvent.change(titleInput, { target: { value: "Graph practice edited" } });
    fireEvent.click(within(sidebar).getByRole("button", { name: "Published" }));

    expect(within(sidebar).queryByText("Graph practice")).toBeNull();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(
      "Graph practice edited",
    );
    expect((screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
