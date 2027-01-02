import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileActivity, ProfileLearning } from "@/components/profile/ProfileOverview";
import { TOPICS, UNIQUE_PROBLEM_IDS } from "@/data/problems";
import { getBillingSummary, type ProBillingSummary } from "@/lib/pro-billing.server";
import { ProgressAccessContext, type ProgressMap } from "@/lib/progress-store";
import { Route as DashboardRoute } from "@/routes/index";
import { Route as LeaderboardRoute } from "@/routes/leaderboard";
import { Route as PracticeRoute } from "@/routes/practice";
import { Route as PricingRoute } from "@/routes/pricing";
import { Route as TopicRoute } from "@/routes/topics.$slug";

const mocks = vi.hoisted(() => ({
  getCommunityLeaderboard: vi.fn(),
  getProBilling: vi.fn(),
  createProCheckout: vi.fn(),
  auth: {
    user: { id: "00000000-0000-4000-8000-000000000101" } as { id: string } | null,
    status: "authenticated" as "authenticated" | "unauthenticated" | "loading",
  },
  online: true,
  topic: null as unknown,
  practiceSearch: {} as Record<string, unknown>,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    ClientOnly: ({ children }: { children: ReactNode }) => children,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    useParams: () => ({ slug: "arrays" }),
    createFileRoute: (path: string) => (options: unknown) => ({
      options,
      useSearch: () => {
        if (path === "/leaderboard") return { filter: "all", page: 1 };
        if (path === "/practice") return mocks.practiceSearch;
        return {};
      },
      useNavigate: () => vi.fn(),
      useLoaderData: () => {
        if (path === "/pricing") return { mode: "test" };
        if (path === "/topics/$slug") return { topic: mocks.topic };
        return undefined;
      },
    }),
  };
});

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/components/WeeklyPracticeGoal", () => ({
  WeeklyPracticeGoal: () => null,
}));

vi.mock("@/components/ProblemTable", () => ({
  ProblemTable: () => null,
}));

vi.mock("@/components/visualizations/TopicVisualizations", () => ({
  TopicVisualizations: () => null,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mocks.auth,
}));

vi.mock("@/hooks/use-online", () => ({
  useOnline: () => mocks.online,
}));

vi.mock("@/lib/community.functions", () => ({
  getCommunityLeaderboard: (...args: unknown[]) => mocks.getCommunityLeaderboard(...args),
}));

vi.mock("@/lib/pro-billing.functions", () => ({
  createProCheckout: (...args: unknown[]) => mocks.createProCheckout(...args),
  getProBilling: (...args: unknown[]) => mocks.getProBilling(...args),
  getProOffer: vi.fn(async () => ({ mode: "test" })),
  getProWeeklyReport: vi.fn(),
  stopProRenewal: vi.fn(),
}));

function createMockRepository(progress: ProgressMap = {}, status: "idle" | "error" = "idle") {
  const snapshot = { progress, status };
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    patch: vi.fn(() => true),
  } as unknown as NonNullable<React.ContextType<typeof ProgressAccessContext>>["repository"];
}

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  mocks.getCommunityLeaderboard.mockReset();
  mocks.getProBilling.mockReset();
  mocks.createProCheckout.mockReset();
  mocks.auth.user = { id: "00000000-0000-4000-8000-000000000101" };
  mocks.auth.status = "authenticated";
  mocks.online = true;
  mocks.topic = TOPICS[0];
  mocks.practiceSearch = {};
});

afterEach(() => {
  cleanup();
  delete process.env.RAZORPAY_MODE;
});

describe("live-data fallback states", () => {
  it("keeps Dashboard counts hidden while progress is not ready and renders 0 only when ready", () => {
    const DashboardPage = DashboardRoute.options.component!;
    const repository = createMockRepository({});

    const { rerender } = render(
      <ProgressAccessContext.Provider value={{ owner: "account:test", ready: false, repository }}>
        <DashboardPage />
      </ProgressAccessContext.Provider>,
    );

    expect(screen.getByRole("status").textContent).toContain("Waiting for your progress to load");
    expect(screen.queryByText(/\/ \d+ problems/)).toBeNull();
    expect(screen.queryByText(/Nothing yet/)).toBeNull();

    rerender(
      <ProgressAccessContext.Provider value={{ owner: "account:test", ready: true, repository }}>
        <DashboardPage />
      </ProgressAccessContext.Provider>,
    );

    expect(screen.getByText(new RegExp(`/ ${UNIQUE_PROBLEM_IDS.length} problems`))).toBeTruthy();
    expect(screen.getByText(/Nothing yet/)).toBeTruthy();
  });

  it("shows an unavailable alert on Dashboard when initial progress sync fails", () => {
    const DashboardPage = DashboardRoute.options.component!;
    const repository = createMockRepository({}, "error");

    render(
      <ProgressAccessContext.Provider
        value={{ owner: "account:test", ready: false, failed: true, repository }}
      >
        <DashboardPage />
      </ProgressAccessContext.Provider>,
    );

    expect(screen.getByRole("alert").textContent).toContain("progress is temporarily unavailable");
    expect(screen.queryByText(/Waiting for your progress to load/)).toBeNull();
    expect(screen.queryByText(/\/ \d+ problems/)).toBeNull();
  });

  it("hides 0% progress on Topic Tracks, Topic Detail, and LevelAccordion while progress is not ready", () => {
    const PracticePage = PracticeRoute.options.component!;
    const TopicPage = TopicRoute.options.component!;
    const repository = createMockRepository({});

    mocks.practiceSearch = { status: "solved" };
    render(
      <ProgressAccessContext.Provider value={{ owner: "account:test", ready: false, repository }}>
        <PracticePage />
      </ProgressAccessContext.Provider>,
    );
    expect(screen.getByRole("status").textContent).toContain("Waiting for your progress to load");
    expect(screen.queryByText(/Showing 0 of/)).toBeNull();

    cleanup();

    mocks.practiceSearch = {};
    render(
      <ProgressAccessContext.Provider value={{ owner: "account:test", ready: false, repository }}>
        <PracticePage />
      </ProgressAccessContext.Provider>,
    );
    expect(screen.getAllByText("Loading progress…").length).toBeGreaterThan(0);
    expect(screen.queryByText("0%")).toBeNull();

    cleanup();

    render(
      <ProgressAccessContext.Provider value={{ owner: "account:test", ready: false, repository }}>
        <TopicPage />
      </ProgressAccessContext.Provider>,
    );
    expect(screen.getByRole("status").textContent).toContain("Loading progress");
    expect(screen.getAllByText(/Loading progress…/).length).toBeGreaterThan(1);
    expect(screen.queryByText(/0%/)).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows unavailable progress states on Topic Tracks and Topic Detail when initial sync fails", () => {
    const PracticePage = PracticeRoute.options.component!;
    const TopicPage = TopicRoute.options.component!;
    const repository = createMockRepository({}, "error");

    mocks.practiceSearch = { status: "solved" };
    render(
      <ProgressAccessContext.Provider
        value={{ owner: "account:test", ready: false, failed: true, repository }}
      >
        <PracticePage />
      </ProgressAccessContext.Provider>,
    );
    expect(screen.getByRole("alert").textContent).toContain("progress is temporarily unavailable");
    expect(screen.queryByText(/Waiting for your progress to load/)).toBeNull();

    cleanup();

    mocks.practiceSearch = {};
    render(
      <ProgressAccessContext.Provider
        value={{ owner: "account:test", ready: false, failed: true, repository }}
      >
        <PracticePage />
      </ProgressAccessContext.Provider>,
    );
    expect(screen.getAllByText("Progress unavailable").length).toBeGreaterThan(0);
    expect(screen.queryByText("Loading progress…")).toBeNull();

    cleanup();

    render(
      <ProgressAccessContext.Provider
        value={{ owner: "account:test", ready: false, failed: true, repository }}
      >
        <TopicPage />
      </ProgressAccessContext.Provider>,
    );
    expect(screen.getByRole("alert").textContent).toContain("Progress temporarily unavailable.");
    expect(screen.getAllByText(/Progress unavailable/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Loading progress…/)).toBeNull();
  });

  it("reports billing as unavailable instead of free when billing mode is unconfigured or fails", async () => {
    delete process.env.RAZORPAY_MODE;
    const summary = await getBillingSummary({} as never, "user-1");
    expect(summary).toMatchObject({
      status: "unavailable",
      hasAccess: false,
      canStart: false,
      canCancel: false,
    });

    const PricingPage = PricingRoute.options.component!;
    const unavailableSummary: ProBillingSummary = {
      status: "unavailable",
      hasAccess: false,
      paidThrough: null,
      nextChargeAt: null,
      checkoutUrl: null,
      amountPaise: null,
      canStart: false,
      canCancel: false,
      renewalCancelled: false,
    };
    mocks.getProBilling.mockResolvedValueOnce(unavailableSummary);

    render(<PricingPage />);
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe("Billing status unavailable"),
    );
    expect(screen.queryByText("Free plan")).toBeNull();

    cleanup();

    const freeSummary: ProBillingSummary = {
      ...unavailableSummary,
      status: "free",
      canStart: true,
    };
    mocks.getProBilling
      .mockResolvedValueOnce(freeSummary)
      .mockRejectedValueOnce(new Error("offline"));

    render(<PricingPage />);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Free plan"));

    fireEvent.click(screen.getByRole("button", { name: "Refresh status" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("couldn’t load your billing status"),
    );
    expect(screen.getByText(/Showing your last loaded billing status/)).toBeTruthy();

    mocks.createProCheckout.mockResolvedValueOnce({
      ...freeSummary,
      status: "created",
      checkoutUrl: "https://rzp.io/rzp/test",
      amountPaise: 4900,
      canStart: false,
    });
    fireEvent.click(screen.getByRole("button", { name: /Choose Pro Monthly/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Waiting for payment"));
    expect(screen.queryByText(/Showing your last loaded billing status/)).toBeNull();
  });

  it("distinguishes unavailable profile activity from zero activity", () => {
    const { rerender } = render(<ProfileActivity activity={undefined} />);
    expect(screen.getByText("Daily activity is temporarily unavailable.")).toBeTruthy();
    expect(screen.queryByText(/problems solved in the last 52 weeks/)).toBeNull();

    rerender(<ProfileActivity activity={{}} />);
    expect(screen.getByText(/problems solved in the last 52 weeks/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Daily activity calendar" }).tabIndex).toBe(0);
  });

  it("summarizes solved problems, streaks, and active days as labelled values", () => {
    render(
      <ProfileLearning
        stats={{ solved: 32, total: 835, currentStreak: 1, longestStreak: 7, activeDays: 20 }}
      />,
    );
    const summary = screen.getByRole("region", { name: "Learning stats" });
    const values = Object.fromEntries(
      Array.from(summary.querySelectorAll("dt"), (term) => [
        term.textContent,
        term.nextElementSibling?.textContent,
      ]),
    );
    expect(values).toEqual({
      Solved: "32/ 835",
      "Current streak": "1 day",
      "Longest streak": "7 days",
      "Active days": "20",
    });
  });

  it("shows unavailable, empty, and stale states on Leaderboard without inventing rows", async () => {
    const LeaderboardPage = LeaderboardRoute.options.component!;

    mocks.getCommunityLeaderboard.mockRejectedValueOnce(new Error("network"));
    renderWithQuery(<LeaderboardPage />);
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("The leaderboard couldn’t load."),
    );
    expect(screen.queryByRole("list", { name: "Member rankings" })).toBeNull();

    cleanup();

    mocks.getCommunityLeaderboard.mockResolvedValueOnce({
      entries: [],
      total: 0,
      syncedAt: null,
      viewer: null,
    });
    renderWithQuery(<LeaderboardPage />);
    await waitFor(() =>
      expect(screen.getByText("No members have joined in this role yet.")).toBeTruthy(),
    );

    cleanup();

    mocks.getCommunityLeaderboard
      .mockResolvedValueOnce({
        entries: [
          {
            rank: 1,
            githubId: "123",
            githubLogin: "octocat",
            profileSlug: "octocat",
            roles: ["contributor"],
            points: 10,
            mergedPrs: 1,
            completedIssues: 0,
            referrals: 0,
            isYou: false,
          },
        ],
        total: 1,
        syncedAt: "2026-12-27T00:00:00Z",
        viewer: null,
      })
      .mockRejectedValueOnce(new Error("refresh failed"));

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <LeaderboardPage />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText("@octocat")).toBeTruthy());

    await act(async () => {
      await client.invalidateQueries({ queryKey: ["community-leaderboard"] });
    });

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Rankings couldn’t refresh."),
    );
    expect(screen.getByText("@octocat")).toBeTruthy();
  });
});
