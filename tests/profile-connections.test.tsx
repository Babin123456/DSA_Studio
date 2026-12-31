import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProfileConnections } from "@/components/profile/ProfileConnections";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, params }: { children: React.ReactNode; params?: { slug?: string } }) => (
    <a href={"/profile/" + (params?.slug ?? "")}>{children}</a>
  ),
}));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: vi.fn() }));

const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
const followerId = "20cb5414-4bc2-41f8-9b19-2a126b440045";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderConnections({ followers = 5, legacy = false } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileConnections profileId={profileId} name="Ada" followers={followers} legacy={legacy} />
    </QueryClientProvider>,
  );
}

it("keeps the Followers button and dialog working when count_public_profile_following fails and lets the user retry", async () => {
  let countAttempt = 0;
  const rpc = vi.fn((fn: string, params: { direction?: string }) => {
    if (fn === "count_public_profile_following") {
      countAttempt += 1;
      return Promise.resolve(
        countAttempt === 1
          ? { data: null, error: { code: "500", message: "Service unavailable" } }
          : { data: 3, error: null },
      );
    }
    if (fn === "read_public_profile_connections") {
      return {
        abortSignal: async () => ({
          data:
            params.direction === "followers"
              ? [{ profile_id: followerId, username: "bob", display_name: "Bob" }]
              : [],
          error: null,
        }),
      };
    }
    return Promise.resolve({ data: null, error: null });
  });
  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc,
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);

  renderConnections({ followers: 5 });

  // Followers button stays available immediately and opens the Followers dialog even when Following count fails.
  const followersBtn = screen.getByRole("button", { name: "5 followers" });
  expect(await screen.findByText(/Following count unavailable/i)).toBeTruthy();
  const retryBtn = screen.getByRole("button", { name: "Retry following count" });
  expect(screen.queryByRole("button", { name: /\d+ following/i })).toBeNull();

  fireEvent.click(followersBtn);
  const dialog = await screen.findByRole("dialog", { name: "Ada’s connections" });
  expect(await within(dialog).findByText("Bob")).toBeTruthy();
  expect(within(dialog).getByRole("link", { name: /@bob/ }).getAttribute("href")).toBe(
    `/profile/${followerId}`,
  );
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // Retrying reloads only the real Following count from RPC.
  fireEvent.click(retryBtn);
  expect(await screen.findByRole("button", { name: "3 following" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "5 followers" })).toBeTruthy();
});

it("keeps Followers interactive and displays unavailable retry state when count_public_profile_following returns PGRST202 without inventing a Following count", async () => {
  const rpc = vi.fn((fn: string) => {
    if (fn === "count_public_profile_following") {
      return Promise.resolve({ data: null, error: { code: "PGRST202", message: "Missing RPC" } });
    }
    if (fn === "read_public_profile_connections") {
      return {
        abortSignal: async () => ({
          data: [{ profile_id: followerId, username: "grace", display_name: "Grace Hopper" }],
          error: null,
        }),
      };
    }
    return Promise.resolve({ data: null, error: null });
  });
  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc,
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);

  renderConnections({ followers: 1 });

  const followersBtn = screen.getByRole("button", { name: "1 follower" });
  expect(await screen.findByText("Following count unavailable.")).toBeTruthy();
  const retryBtn = screen.getByRole("button", { name: "Retry following count" });
  expect(screen.queryByRole("button", { name: /\d+ following/i })).toBeNull();

  fireEvent.click(followersBtn);
  const dialog = await screen.findByRole("dialog", { name: "Ada’s connections" });
  expect(await within(dialog).findByText("Grace Hopper")).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(retryBtn);
  await waitFor(() =>
    expect(rpc.mock.calls.filter(([fn]) => fn === "count_public_profile_following")).toHaveLength(
      2,
    ),
  );
  expect(screen.getByText("Following count unavailable.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /\d+ following/i })).toBeNull();
});

it("keeps Followers interactive while count_public_profile_following is pending without showing a placeholder Following count", async () => {
  const rpc = vi.fn((fn: string) => {
    if (fn === "count_public_profile_following") {
      return new Promise(() => {});
    }
    return {
      abortSignal: async () => ({ data: [], error: null }),
    };
  });
  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc,
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);

  renderConnections({ followers: 4 });

  expect(screen.getByRole("button", { name: "4 followers" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /\d+ following/i })).toBeNull();
});

it("renders plain follower count without querying connection RPCs on legacy profiles", () => {
  const rpc = vi.fn();
  vi.mocked(getSupabaseBrowserClient).mockReturnValue({
    rpc,
  } as unknown as ReturnType<typeof getSupabaseBrowserClient>);

  renderConnections({ followers: 2, legacy: true });

  expect(screen.getByText("2 followers")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "2 followers" })).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
});
