import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OAuthSignInButtons } from "@/components/auth/OAuthSignInButtons";

const mockSignInWithOAuth = vi.fn().mockResolvedValue({ error: null });

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    signInWithOAuth: mockSignInWithOAuth,
    isSupabaseConfigured: true,
  }),
}));

beforeEach(() => {
  mockSignInWithOAuth.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("Google sign-in rollout (Issue #111)", () => {
  it("renders both GitHub and Google sign-in buttons and triggers Google OAuth", () => {
    render(<OAuthSignInButtons />);

    const googleBtn = screen.getByRole("button", { name: /Continue with Google/i });
    const githubBtn = screen.getByRole("button", { name: /Continue with GitHub/i });
    expect(googleBtn).toBeTruthy();
    expect(githubBtn).toBeTruthy();

    fireEvent.click(googleBtn);
    expect(mockSignInWithOAuth).toHaveBeenCalledWith("google", "/");
  });

  it("triggers Google OAuth with next path when provided", () => {
    render(<OAuthSignInButtons next="/pricing" />);

    fireEvent.click(screen.getByRole("button", { name: /Continue with Google/i }));
    expect(mockSignInWithOAuth).toHaveBeenCalledWith("google", "/pricing");
  });

  it("triggers GitHub OAuth with next path when provided", () => {
    render(<OAuthSignInButtons next="/pricing" />);

    fireEvent.click(screen.getByRole("button", { name: /Continue with GitHub/i }));
    expect(mockSignInWithOAuth).toHaveBeenCalledWith("github", "/pricing");
  });

  it("hides Google and keeps GitHub available when VITE_GOOGLE_AUTH_ENABLED is false", async () => {
    vi.stubEnv("VITE_GOOGLE_AUTH_ENABLED", "false");
    vi.resetModules();
    try {
      const { OAuthSignInButtons: DisabledGoogleButtons } = await import(
        "@/components/auth/OAuthSignInButtons"
      );
      render(<DisabledGoogleButtons />);

      expect(screen.queryByRole("button", { name: /Continue with Google/i })).toBeNull();
      const githubBtn = screen.getByRole("button", { name: /Continue with GitHub/i });
      expect(githubBtn).toBeTruthy();

      fireEvent.click(githubBtn);
      expect(mockSignInWithOAuth).toHaveBeenCalledWith("github", "/");
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
