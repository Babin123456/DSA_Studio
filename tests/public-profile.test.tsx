import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/profile.$slug";
import { useAuth } from "@/hooks/useAuth";
import { fetchPublishedCardStats } from "@/lib/studio-card.functions";
import { getProfile, updateProfile } from "@/lib/auth/profile.functions";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
const otherProfileId = "20cb5414-4bc2-41f8-9b19-2a126b440045";
const viewerId = "44d0399d-36cc-4bcf-99d2-d847ddb119ff";
const { navigate, invalidate, routeState } = vi.hoisted(() => ({
  navigate: vi.fn(),
  invalidate: vi.fn(),
  routeState: {
    slug: "ada",
    loaderData: {
      profileId: "36d0399d-36cc-4bcf-99d2-d847ddb119cb",
      urlSegment: "ada",
    },
  },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => ({ slug: routeState.slug }),
    useSearch: () => ({}),
    useLoaderData: () => routeState.loaderData,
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
  routeState.slug = "ada";
  routeState.loaderData = { profileId, urlSegment: "ada" };
  cleanup();
  vi.resetAllMocks();
});

it("advertises square dimensions when a profile uses the Studio favicon", () => {
  const head = Route.options.head!;
  const loaderData = {
    profileId,
    urlSegment: "ada",
    publicHandle: "ada",
    title: "Ada | DSA Studio",
    description: "Coding profile",
    image: "https://studio.example/favicon.png",
  };
  const metadata = head({ loaderData } as Parameters<typeof head>[0]);

  expect(metadata?.meta).toEqual(
    expect.arrayContaining([
      { property: "og:image", content: loaderData.image },
      { property: "og:image:width", content: "512" },
      { property: "og:image:height", content: "512" },
    ]),
  );
});

function openProfile(owner: boolean, queryClient = new QueryClient()) {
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
  return render(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );
}

it("reuses the profile on a quick revisit without making another profile request", async () => {
  const queryClient = new QueryClient();
  const firstView = openProfile(false, queryClient);
  await screen.findByRole("heading", { name: "Ada", level: 1 }, { timeout: 5000 });
  firstView.unmount();
  vi.mocked(getSupabaseBrowserClient).mockClear();

  openProfile(false, queryClient);
  expect(screen.getByRole("heading", { name: "Ada", level: 1 })).toBeTruthy();
  expect(getSupabaseBrowserClient).not.toHaveBeenCalled();
}, 15_000);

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
    await within(screen.getByRole("dialog", { name: "Edit profile card" })).findByText(
      "Card settings",
    ),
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

function makeProfileRow(
  id: string,
  username: string,
  displayName: string,
  { mine = false, following = false, followers = 0 } = {},
) {
  return {
    profile_id: id,
    username,
    display_name: displayName,
    avatar_url: null,
    created_at: "2026-12-01T00:00:00Z",
    mine,
    followers,
    following,
    solved: 10,
    active_days: 4,
    current_streak: 1,
    longest_streak: 2,
    activity: { [new Date().toISOString().slice(0, 10)]: 1 },
    snapshot: null,
    saved_at: null,
  };
}

function setupMultiProfileEnv({
  upsert,
  deleteEq,
}: {
  upsert?: ReturnType<typeof vi.fn>;
  deleteEq?: ReturnType<typeof vi.fn>;
}) {
  const followedTargets = new Set<string>();
  vi.mocked(useAuth).mockReturnValue({
    user: { id: viewerId },
    status: "authenticated",
  } as ReturnType<typeof useAuth>);
  vi.mocked(fetchPublishedCardStats).mockResolvedValue([]);

  const rows: Record<string, ReturnType<typeof makeProfileRow>> = {
    [profileId]: makeProfileRow(profileId, "ada", "Ada"),
    [otherProfileId]: makeProfileRow(otherProfileId, "bob", "Bob"),
    [viewerId]: makeProfileRow(viewerId, "viewer", "Viewer", { mine: true }),
  };

  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc: (_fn: string, params: { identifier: string }) => ({
      maybeSingle: async () => {
        const base = rows[params.identifier] ?? null;
        if (!base) return { error: null, data: null };
        return {
          error: null,
          data: {
            ...base,
            following: followedTargets.has(base.profile_id),
            followers: followedTargets.has(base.profile_id) ? 1 : 0,
          },
        };
      },
    }),
    from: () => ({
      upsert:
        upsert ??
        vi.fn(async ({ target }: { target: string }) => {
          followedTargets.add(target);
          return { error: null };
        }),
      delete: () => ({
        eq:
          deleteEq ??
          vi.fn(async (_col: string, target: string) => {
            followedTargets.delete(target);
            return { error: null };
          }),
      }),
    }),
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);
}

it("supports authenticated Follow and Unfollow on profile_follows", async () => {
  const upsert = vi.fn(async () => ({ error: null }));
  const deleteEq = vi.fn(async () => ({ error: null }));
  setupMultiProfileEnv({ upsert, deleteEq });

  // Override read to reflect toggle on subsequent refetches cleanly.
  let isFollowing = false;
  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc: () => ({
      maybeSingle: async () => ({
        error: null,
        data: makeProfileRow(profileId, "ada", "Ada", {
          following: isFollowing,
          followers: isFollowing ? 1 : 0,
        }),
      }),
    }),
    from: () => ({
      upsert: vi.fn(async (payload, opts) => {
        upsert(payload, opts);
        isFollowing = true;
        return { error: null };
      }),
      delete: () => ({
        eq: vi.fn(async (col, target) => {
          deleteEq(col, target);
          isFollowing = false;
          return { error: null };
        }),
      }),
    }),
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);

  const View = Route.options.component!;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <View />
    </QueryClientProvider>,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Follow" }));
  await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
  expect(upsert).toHaveBeenCalledWith(
    { target: profileId },
    { onConflict: "follower,target", ignoreDuplicates: true },
  );
  const unfollowBtn = await screen.findByRole("button", { name: "Unfollow" });

  fireEvent.click(unfollowBtn);
  await waitFor(() => expect(deleteEq).toHaveBeenCalledWith("target", profileId));
  expect(await screen.findByRole("button", { name: "Follow" })).toBeTruthy();
});

it("clears failed Follow/Unfollow mutation errors when navigating to another profile", async () => {
  const upsert = vi.fn(async () => ({ error: { message: "Follow failed" } }));
  setupMultiProfileEnv({ upsert });

  const queryClient = new QueryClient();
  const View = Route.options.component!;
  const { rerender } = render(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Follow" }));
  expect(await screen.findByText("Could not change your follow. Try again.")).toBeTruthy();

  // Navigate to Bob's profile.
  routeState.slug = "bob";
  routeState.loaderData = { profileId: otherProfileId, urlSegment: "bob" };
  rerender(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("heading", { name: "Bob", level: 1 })).toBeTruthy();
  expect(screen.queryByText("Could not change your follow. Try again.")).toBeNull();
  expect(screen.getByRole("button", { name: "Follow" }).hasAttribute("disabled")).toBe(false);

  // Navigate to viewer's own profile (where Follow isn't shown).
  routeState.slug = "viewer";
  routeState.loaderData = { profileId: viewerId, urlSegment: "viewer" };
  rerender(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("heading", { name: "Viewer", level: 1 })).toBeTruthy();
  expect(screen.queryByText("Could not change your follow. Try again.")).toBeNull();
});

it("does not carry in-flight pending or late-failing Follow mutation state across profiles", async () => {
  let resolveUpsert!: (res: { error: { message: string } | null }) => void;
  const upsert = vi.fn(
    () =>
      new Promise<{ error: { message: string } | null }>((resolve) => {
        resolveUpsert = resolve;
      }),
  );
  setupMultiProfileEnv({ upsert });

  const queryClient = new QueryClient();
  const View = Route.options.component!;
  const { rerender } = render(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );

  async function settleAdaMutation(
    result: { error: { message: string } | null },
    expectedStatus: "error" | "success",
  ) {
    const pending = queryClient
      .getMutationCache()
      .getAll()
      .filter((mutation) => mutation.state.status === "pending");
    expect(pending).toHaveLength(1);
    const [adaMutation] = pending;
    expect((adaMutation.state.variables as { profile_id?: string } | undefined)?.profile_id).toBe(
      profileId,
    );

    resolveUpsert(result);

    await waitFor(() => {
      expect(adaMutation.state.status).toBe(expectedStatus);
      expect(queryClient.isMutating()).toBe(0);
    });

    // Flush TanStack Query's macrotask observer notifications and resulting React updates.
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  }

  function expectBobFollowIdle() {
    expect(screen.queryByText("Could not change your follow. Try again.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Unfollow" })).toBeNull();
    expect(screen.getByRole("button", { name: "Follow" }).hasAttribute("disabled")).toBe(false);
  }

  const adaFollow = await screen.findByRole("button", { name: "Follow" });
  fireEvent.click(adaFollow);
  await waitFor(() => expect(adaFollow.hasAttribute("disabled")).toBe(true));

  // Navigate to Bob while Ada's Follow mutation is still in flight.
  routeState.slug = "bob";
  routeState.loaderData = { profileId: otherProfileId, urlSegment: "bob" };
  rerender(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("heading", { name: "Bob", level: 1 })).toBeTruthy();
  expectBobFollowIdle();

  // Settle Ada's mutation with a failure after navigation.
  await settleAdaMutation({ error: { message: "Late failure" } }, "error");
  expectBobFollowIdle();

  // Navigate back to Ada, start another Follow mutation, switch to Bob before it settles, and verify late success settles cleanly.
  routeState.slug = "ada";
  routeState.loaderData = { profileId, urlSegment: "ada" };
  rerender(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );
  const adaAgain = await screen.findByRole("button", { name: "Follow" });
  fireEvent.click(adaAgain);
  await waitFor(() => expect(adaAgain.hasAttribute("disabled")).toBe(true));

  routeState.slug = "bob";
  routeState.loaderData = { profileId: otherProfileId, urlSegment: "bob" };
  rerender(
    <QueryClientProvider client={queryClient}>
      <View />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("heading", { name: "Bob", level: 1 })).toBeTruthy();
  expectBobFollowIdle();

  await settleAdaMutation({ error: null }, "success");
  expectBobFollowIdle();
});
