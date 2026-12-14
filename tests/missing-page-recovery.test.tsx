import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MissingPageRecovery } from "@/components/MissingPageRecovery";
import { isTransientConnectionError, resolveRecoveryContext } from "@/lib/recovery";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
});

describe("resolveRecoveryContext", () => {
  it("resolves shared sheet links with practice, dashboard, and sign-in recovery", () => {
    const ctx = resolveRecoveryContext("/s/expired-token-123");
    expect(ctx.kind).toBe("shared-sheet");
    expect(ctx.statusCode).toBe(404);
    expect(ctx.links.map((l) => l.to)).toEqual(["/practice", "/", "/login"]);
  });

  it("resolves profile routes to dashboard and problem catalog", () => {
    const ctx = resolveRecoveryContext("/u/nonexistent-user");
    expect(ctx.kind).toBe("profile");
    expect(ctx.links.map((l) => l.to)).toEqual(["/", "/problems"]);
  });

  it("resolves visualization routes to visualization lab and custom scene", () => {
    const ctx = resolveRecoveryContext("/visualizations/unknown-algo");
    expect(ctx.kind).toBe("visualization");
    expect(ctx.links.map((l) => l.to)).toEqual(["/visualizations", "/visualizations/custom"]);
  });

  it("resolves topic routes to problems and dashboard", () => {
    const ctx = resolveRecoveryContext("/topics/missing-topic");
    expect(ctx.kind).toBe("topic");
    expect(ctx.links.map((l) => l.to)).toEqual(["/problems", "/"]);
  });

  it("resolves workspace routes to dashboard and study queue", () => {
    const ctx = resolveRecoveryContext("/sheets/missing");
    expect(ctx.kind).toBe("workspace");
    expect(ctx.links.map((l) => l.to)).toEqual(["/", "/study"]);
  });

  it("falls back to general recovery for unknown URLs", () => {
    const ctx = resolveRecoveryContext("/some/random/404");
    expect(ctx.kind).toBe("general");
    expect(ctx.statusCode).toBe(404);
  });
});

describe("isTransientConnectionError", () => {
  it("detects network, timeout, and 5xx errors as transient", () => {
    expect(isTransientConnectionError(new Error("Network request failed"))).toBe(true);
    expect(isTransientConnectionError(new Error("Request timed out"))).toBe(true);
    expect(isTransientConnectionError({ status: 503 })).toBe(true);
    expect(isTransientConnectionError({ status: 429 })).toBe(true);
  });

  it("does not classify 404 or generic validation errors as transient", () => {
    expect(isTransientConnectionError({ status: 404 })).toBe(false);
    expect(isTransientConnectionError(new Error("Invalid token"))).toBe(false);
    expect(isTransientConnectionError(null)).toBe(false);
  });
});

describe("MissingPageRecovery component", () => {
  it("renders signed-out shared link recovery with accessible links and help action", () => {
    render(<MissingPageRecovery mode="not-found" pathname="/s/broken-link" />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "This shared sheet link no longer resolves",
    );
    expect(screen.getByRole("link", { name: /Explore practice/i }).getAttribute("href")).toBe(
      "/practice",
    );
    expect(screen.getByRole("link", { name: /Sign in/i }).getAttribute("href")).toBe("/login");
    expect(
      screen.getByRole("link", { name: /Report a broken link/i }).getAttribute("target"),
    ).toBe("_blank");
  });

  it("distinguishes transient connection errors and wires keyboard-focusable retry", () => {
    const onRetry = vi.fn();
    render(
      <MissingPageRecovery
        mode="error"
        pathname="/s/abc"
        error={new Error("Failed to fetch")}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByText("Temporary connection issue")).toBeTruthy();
    const retryBtn = screen.getByRole("button", { name: /Try again/i });
    retryBtn.focus();
    expect(document.activeElement).toBe(retryBtn);
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
