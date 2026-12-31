import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/leaderboard";

const mocks = vi.hoisted(() => ({
  auth: { user: { id: "studio-user" } },
  online: true,
  search: { filter: "all" as "all" | "ambassador" | "contributor", page: 1 },
  getBoard: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useSearch: () => mocks.search,
  }),
  Link: ({
    children,
    to,
    search,
    onClick,
  }: {
    children: ReactNode;
    to: string;
    search?: Record<string, unknown>;
    onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  }) => (
    <a
      href={to}
      data-search={JSON.stringify(search)}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
        if (search) Object.assign(mocks.search, search);
      }}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

vi.mock("@/components/CommunityRecognition", () => ({
  CommunityAvatar: () => <span />,
  CommunityGithubLink: ({ login }: { login: string }) => <span>{login}</span>,
  CommunityRoleBadge: () => <span />,
  CommunityScoreStats: () => <div />,
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mocks.auth,
}));

vi.mock("@/hooks/use-online", () => ({
  useOnline: () => mocks.online,
}));

vi.mock("@/lib/community.functions", () => ({
  getCommunityLeaderboard: mocks.getBoard,
}));

function makeEntry(rank: number, githubId: string, points: number, isYou = false) {
  return {
    rank,
    githubId,
    githubLogin: `user-${githubId}`,
    profileSlug: null,
    roles: ["contributor"],
    mergedPrs: 2,
    completedIssues: 1,
    referrals: 0,
    points,
    isYou,
  };
}

function makeBoard(entries: ReturnType<typeof makeEntry>[], viewerRank: number | null) {
  return {
    eligible: true,
    syncedAt: null,
    total: 50,
    viewer: {
      points: 100,
      mergedPrs: 10,
      completedIssues: 5,
      referrals: 2,
    },
    viewerRank,
    entries,
  };
}

function renderLeaderboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const Page = Route.options.component!;

  const result = render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );

  return { ...result, client };
}

beforeEach(() => {
  mocks.online = true;
  mocks.search.filter = "all";
  mocks.search.page = 1;
  mocks.getBoard.mockReset();
});

afterEach(cleanup);

describe("community leaderboard", () => {
  it("finds the viewer beyond the first page", async () => {
    mocks.getBoard.mockResolvedValue(makeBoard([makeEntry(1, "101", 200)], 26));

    renderLeaderboard();

    const findRank = await screen.findByRole("link", {
      name: "Find my rank",
    });

    expect(JSON.parse(findRank.getAttribute("data-search")!)).toEqual({
      filter: "all",
      page: 2,
    });
  });

  it("renders the server-provided order for tied scores", async () => {
    mocks.getBoard.mockResolvedValue(
      makeBoard([makeEntry(26, "101", 100), makeEntry(27, "202", 100, true)], 27),
    );

    mocks.search.page = 2;

    renderLeaderboard();

    expect(await screen.findByLabelText("Rank 26")).toBeTruthy();
    expect(screen.getByLabelText("Rank 27")).toBeTruthy();
    expect(screen.getByText("user-101")).toBeTruthy();
    expect(screen.getByText("user-202")).toBeTruthy();
  });

  it("explains when the viewer is excluded by the active role filter", async () => {
    mocks.search.filter = "ambassador";

    mocks.getBoard.mockResolvedValue(makeBoard([makeEntry(1, "101", 200)], null));

    renderLeaderboard();

    expect(
      await screen.findByText(/Your account isn't included in this role filter/i),
    ).toBeTruthy();
  });

  it("moves focus to the viewer row only after Find my rank is activated", async () => {
    mocks.search.page = 2;

    mocks.getBoard.mockResolvedValue(makeBoard([makeEntry(26, "202", 100, true)], 26));

    renderLeaderboard();

    const viewerRow = await screen.findByText("user-202");
    const row = viewerRow.closest("li");

    expect(row).not.toBeNull();
    expect(document.activeElement).not.toBe(row);

    fireEvent.click(await screen.findByRole("link", { name: "Find my rank" }));

    await waitFor(() => {
      expect(document.activeElement).toBe(row);
    });
  });
  it("does not focus the viewer after a later refresh without a new activation", async () => {
    mocks.search.page = 1;

    mocks.getBoard
      .mockResolvedValueOnce(makeBoard([makeEntry(1, "101", 100, false)], 26))
      .mockResolvedValueOnce(makeBoard([], 25))
      .mockResolvedValueOnce(makeBoard([makeEntry(26, "202", 100, true)], 26));

    const { client } = renderLeaderboard();

    fireEvent.click(await screen.findByRole("link", { name: "Find my rank" }));

    await waitFor(() => {
      expect(mocks.getBoard).toHaveBeenCalledTimes(2);
    });

    await waitFor(() => {
      expect(
        client.getQueryState(["community-leaderboard", "studio-user", "all", 2])?.fetchStatus,
      ).toBe("idle");
    });

    await client.invalidateQueries({
      queryKey: ["community-leaderboard", "studio-user", "all", 2],
    });

    const viewerRow = await screen.findByText("user-202");
    const row = viewerRow.closest("li");

    expect(row).not.toBeNull();
    expect(document.activeElement).not.toBe(row);
  });
});
