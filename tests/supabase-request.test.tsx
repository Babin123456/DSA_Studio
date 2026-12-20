import { expect, it, vi } from "vitest";

import { getVerifiedSupabaseSession } from "../src/lib/supabase/server";

const mocks = vi.hoisted(() => ({ getRequest: vi.fn(), getUser: vi.fn(), createClient: vi.fn() }));

vi.mock("@tanstack/react-start/server", () => ({
  getCookies: vi.fn(),
  getRequest: mocks.getRequest,
  setCookie: vi.fn(),
  setResponseHeader: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createClient }));

vi.mock("../src/lib/auth/config", () => ({
  isAuthConfigured: true,
  supabaseUrl: "https://project.supabase.co",
  supabaseKey: "test-key",
}));

it("shares one verification per request and verifies separately for a different request", async () => {
  const firstRequest = new Request("https://studio.example/profile");
  const secondRequest = new Request("https://studio.example/profile");
  mocks.getRequest.mockReturnValue(firstRequest);
  mocks.createClient.mockImplementation(() => ({ auth: { getUser: mocks.getUser } }));
  mocks.getUser
    .mockResolvedValueOnce({ data: { user: { id: "account-a" } }, error: null })
    .mockResolvedValueOnce({ data: { user: { id: "account-b" } }, error: null });

  const first = getVerifiedSupabaseSession();
  expect(getVerifiedSupabaseSession()).toBe(first);
  expect((await first).verification.data.user?.id).toBe("account-a");
  expect(getVerifiedSupabaseSession()).toBe(first);
  expect(mocks.getUser).toHaveBeenCalledTimes(1);

  mocks.getRequest.mockReturnValue(secondRequest);
  const second = getVerifiedSupabaseSession();
  expect((await second).verification.data.user?.id).toBe("account-b");
  expect(mocks.getUser).toHaveBeenCalledTimes(2);
  expect(mocks.createClient).toHaveBeenCalledTimes(2);
});
