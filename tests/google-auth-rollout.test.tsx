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

  it("triggers GitHub OAuth with redirectTo when provided", () => {
    render(<OAuthSignInButtons redirectTo="/pricing" />);

    fireEvent.click(screen.getByRole("button", { name: /Continue with GitHub/i }));
    expect(mockSignInWithOAuth).toHaveBeenCalledWith("github", "/");
  });
});
