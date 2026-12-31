import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CookieMethodsServer } from "@supabase/ssr";

import { Route } from "../src/routes/auth.callback";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  getCookies: vi.fn(),
  setCookie: vi.fn(),
  setResponseHeader: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  initializeProfile: vi.fn(),
  callTelemetryRpc: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
  }),
}));

vi.mock("@tanstack/react-start/server", () => ({
  getCookies: mocks.getCookies,
  setCookie: mocks.setCookie,
  setResponseHeader: mocks.setResponseHeader,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

vi.mock("@/lib/auth/config", () => ({
  isAuthConfigured: true,
  supabaseUrl: "https://example.supabase.co",
  supabaseKey: "test-key",
}));

vi.mock("@/lib/auth/profile.server", () => ({
  initializeProfile: mocks.initializeProfile,
}));

vi.mock("@/lib/telemetry/supabase", () => ({
  callTelemetryRpc: mocks.callTelemetryRpc,
}));

type CallbackHandler = (context: { request: Request }) => Response | Promise<Response>;

const handlers = (
  Route.options as unknown as {
    server: {
      handlers: Record<string, CallbackHandler>;
    };
  }
).server.handlers;

type CookieAdapter = Required<Pick<CookieMethodsServer, "getAll" | "setAll">>;

let adapter: CookieAdapter;

const sessionKey = "sb-example-auth-token";
const verifierKey = `${sessionKey}-code-verifier`;

const sessionChunks = [
  {
    name: `${sessionKey}.0`,
    value: "session-chunk-one",
    options: { path: "/", maxAge: 3600 },
  },
  {
    name: `${sessionKey}.1`,
    value: "session-chunk-two",
    options: { path: "/", maxAge: 3600 },
  },
];

function publishedSessionCookies() {
  return mocks.setCookie.mock.calls.filter(
    ([name, value]) => (name === sessionKey || name.startsWith(`${sessionKey}.`)) && value !== "",
  );
}

async function runCallback(method = "GET") {
  const request = new Request(
    "http://localhost:8080/auth/callback?code=test-code&next=%2Fworkspace",
    { method },
  );

  return handlers[method]({ request });
}

beforeEach(() => {
  vi.resetAllMocks();

  // First login: incoming verifier, but no session.
  mocks.getCookies.mockReturnValue({
    [verifierKey]: "test-verifier",
  });

  mocks.createServerClient.mockImplementation((_url, _key, options: { cookies: CookieAdapter }) => {
    adapter = options.cookies;

    return {
      auth: {
        exchangeCodeForSession: mocks.exchangeCodeForSession,
        getUser: mocks.getUser,
        signOut: mocks.signOut,
      },
    };
  });

  mocks.exchangeCodeForSession.mockImplementation(async () => {
    await adapter.setAll(
      [
        {
          name: verifierKey,
          value: "",
          options: { path: "/", maxAge: 0 },
        },
        ...sessionChunks,
      ],
      {
        "Cache-Control": "private, no-store",
      },
    );

    return { error: null };
  });

  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id: "test-user",
        user_metadata: {},
      },
    },
    error: null,
  });

  mocks.initializeProfile.mockResolvedValue(undefined);

  mocks.signOut.mockResolvedValue({
    error: null,
  });
});

describe("OAuth callback session cookies", () => {
  it("does not exchange OAuth codes on HEAD", async () => {
    const response = await runCallback("HEAD");

    expect(response.status).toBe(204);

    expect(mocks.createServerClient).not.toHaveBeenCalled();

    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();

    expect(mocks.setCookie).not.toHaveBeenCalled();
  });

  it("publishes session chunks only after profile initialization", async () => {
    mocks.initializeProfile.mockImplementation(async () => {
      expect(publishedSessionCookies()).toHaveLength(0);

      const cookies = await adapter.getAll();

      expect(cookies).toEqual(
        expect.arrayContaining(
          sessionChunks.map(({ name, value }) => ({
            name,
            value,
          })),
        ),
      );
    });

    const response = await runCallback();

    expect(response.status).toBe(303);

    expect(response.headers.get("Location")).toBe("/workspace");

    expect(publishedSessionCookies()).toHaveLength(2);

    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("test-code");
    expect(mocks.callTelemetryRpc).not.toHaveBeenCalled();
  });

  it("keeps the authenticated session if referral analytics is unavailable", async () => {
    const code = "00000000-0000-4000-8000-000000000031";
    const browser = "00000000-0000-4000-8000-000000000042";
    mocks.getCookies.mockReturnValue({
      [verifierKey]: "test-verifier",
      dsa_referral: `${code}.${browser}`,
    });
    mocks.callTelemetryRpc.mockRejectedValue(new Error("Telemetry unavailable"));

    const response = await runCallback();
    expect(response.headers.get("Location")).toBe("/workspace");
    expect(publishedSessionCookies()).toHaveLength(2);
    expect(mocks.callTelemetryRpc).toHaveBeenCalledWith(
      "record_referred_signup",
      { p_code: code, p_browser_id: browser, p_user_id: "test-user" },
      undefined,
      undefined,
      1500,
    );
  });

  it("discards every session chunk when profile initialization fails", async () => {
    mocks.initializeProfile.mockRejectedValue(new Error("Profile creation failed"));

    const response = await runCallback();

    expect(response.status).toBe(303);

    expect(response.headers.get("Location")).toContain("profile_init_failed");

    expect(publishedSessionCookies()).toHaveLength(0);

    expect(mocks.signOut).toHaveBeenCalledWith({
      scope: "local",
    });

    // The consumed verifier must still be removed.
    expect(mocks.setCookie).toHaveBeenCalledWith(
      verifierKey,
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it("does not publish session chunks when remote sign-out fails", async () => {
    mocks.initializeProfile.mockRejectedValue(new Error("Profile creation failed"));

    mocks.signOut.mockResolvedValue({
      error: { code: "network_error", status: 503 },
    });

    const response = await runCallback();

    expect(response.headers.get("Location")).toContain("profile_init_failed");

    expect(publishedSessionCookies()).toHaveLength(0);
  });

  it("discards session chunks when sign-out throws", async () => {
    mocks.initializeProfile.mockRejectedValue(new Error("Profile creation failed"));

    mocks.signOut.mockRejectedValue(new Error("Network failure"));

    const response = await runCallback();

    expect(response.headers.get("Location")).toContain("profile_init_failed");

    expect(publishedSessionCookies()).toHaveLength(0);
  });

  it("discards session cookies for an invalid user", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: new Error("Invalid session"),
    });

    const response = await runCallback();

    expect(response.headers.get("Location")).toContain("invalid_session");

    expect(mocks.initializeProfile).not.toHaveBeenCalled();

    expect(publishedSessionCookies()).toHaveLength(0);
  });

  it("discards staged cookies on an unexpected error", async () => {
    mocks.getUser.mockRejectedValue(new Error("Unexpected error"));

    const response = await runCallback();

    expect(response.headers.get("Location")).toContain("authentication_failed");

    expect(publishedSessionCookies()).toHaveLength(0);
  });

  it("preserves cookie expirations during sign-out", async () => {
    mocks.initializeProfile.mockRejectedValue(new Error("Profile creation failed"));

    mocks.signOut.mockImplementation(async () => {
      const cookies = await adapter.getAll();

      expect(cookies).toEqual(
        expect.arrayContaining(
          sessionChunks.map(({ name, value }) => ({
            name,
            value,
          })),
        ),
      );

      await adapter.setAll(
        sessionChunks.map(({ name }) => ({
          name,
          value: "",
          options: { path: "/", maxAge: 0 },
        })),
        {},
      );

      return { error: null };
    });

    await runCallback();

    expect(publishedSessionCookies()).toHaveLength(0);

    for (const chunk of sessionChunks) {
      expect(mocks.setCookie).toHaveBeenCalledWith(
        chunk.name,
        "",
        expect.objectContaining({ maxAge: 0 }),
      );
    }
  });

  it("preserves the exchange failure redirect", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: new Error("Exchange failed"),
    });

    const response = await runCallback();

    expect(response.status).toBe(303);

    expect(response.headers.get("Location")).toContain("authentication_failed");

    expect(mocks.initializeProfile).not.toHaveBeenCalled();

    expect(publishedSessionCookies()).toHaveLength(0);
  });
});
