import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/profile.$slug";
import { useAuth } from "@/hooks/useAuth";
import { fetchPublishedCardStats } from "@/lib/studio-card.functions";
import { getProfile, updateProfile } from "@/lib/auth/profile.functions";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const { navigate, invalidate } = vi.hoisted(() => ({ navigate: vi.fn(), invalidate: vi.fn() }));
const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => ({ slug: "ada" }),
    useSearch: () => ({}),
    useLoaderData: () => ({ profileId, urlSegment: "ada" }),
  }),
  useRouter: () => ({ navigate, invalidate }),
  Link: ({ children }: { children: React.ReactNode }) => <a href="#link">{children}</a>,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@/lib/card-preview.functions", () => ({ getCardPreview: vi.fn() }));
vi.mock("@/lib/studio-card.functions", () => ({ fetchPublishedCardStats: vi.fn() }));
vi.mock("@/lib/auth/profile.functions", () => ({ getProfile: vi.fn(), updateProfile: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: vi.fn() }));
vi.mock("@/components/profile/ProfileConnections", () => ({ ProfileConnections: () => null }));
vi.mock("@/components/profile/CardStudio", () => ({ CardStudio: () => <p>Card settings</p> }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function openProfile(owner: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    user: owner ? { id: profileId } : null,
    status: owner ? "authenticated" : "guest",
  } as ReturnType<typeof useAuth>);
  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc: () => ({
      maybeSingle: async () => ({
        error: null,
        data: {
          profile_id: profileId,
          username: "ada",
          display_name: "Ada",
          mine: owner,
          followers: 0,
          following: false,
          solved: 24,
          active_days: 8,
          current_streak: 2,
          longest_streak: 5,
          activity: { [new Date().toISOString().slice(0, 10)]: 3 },
          snapshot: {
            name: "Ada",
            tagline: "",
            palette: "Studio",
            photo: "",
            links: [{ site: "GitHub", handle: "ada", value: 3, stars: 1 }],
            stats: { solved: 2, total: 100, currentStreak: 0, longestStreak: 1, activeDays: 1 },
          },
          saved_at: "2026-12-01T00:00:00Z",
        },
      }),
    }),
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);
  vi.mocked(fetchPublishedCardStats).mockResolvedValue([
    {
      site: "GitHub",
      handle: "ada",
      stats: { site: "GitHub", handle: "ada", value: 9, stars: 4 },
      stale: false,
    },
  ]);
  const View = Route.options.component!;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <View />
    </QueryClientProvider>,
  );
}

it("shows activity and refreshed card stats to a visitor without owner controls", async () => {
  openProfile(false);
  const metrics = await screen.findByRole("list", { name: "Platform stats" }, { timeout: 5000 });
  await waitFor(
    () => {
      expect(fetchPublishedCardStats).toHaveBeenCalledWith({ data: profileId });
      expect(metrics.textContent).toContain("9 repos");
    },
    { timeout: 5000 },
  );
  const activity = screen.getByRole("region", { name: "Activity" });
  expect(within(activity).getByText("3")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Edit profile", exact: true })).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit card", exact: true })).toBeNull();
}, 15_000);

it("lets the owner open both editors and save profile details without leaving the public route", async () => {
  vi.mocked(getProfile).mockResolvedValue({
    username: "ada",
    displayName: "Ada",
    bio: null,
    createdAt: "2026-12-01T00:00:00Z",
    publicHandle: "ada",
    urlSegment: "ada",
    canEditHandle: true,
  });
  openProfile(true);
  fireEvent.click(await screen.findByRole("button", { name: "Edit card", exact: true }));
  expect(
    within(screen.getByRole("dialog", { name: "Edit profile card" })).getByText("Card settings"),
  ).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "Edit profile", exact: true }));
  const dialog = screen.getByRole("dialog", { name: "Edit profile", exact: true });
  fireEvent.change(await within(dialog).findByRole("textbox", { name: "Display name" }), {
    target: { value: "Ada Lovelace" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
  await vi.waitFor(() =>
    expect(updateProfile).toHaveBeenCalledWith({
      data: { displayName: "Ada Lovelace", bio: "", publicHandle: undefined },
    }),
  );
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.getByRole("region", { name: "Activity" })).toBeTruthy();
}, 15_000);
