import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/apply";

const mocks = vi.hoisted(() => ({
  auth: {
    user: { id: "studio-user", name: "Existing learner" },
    isAuthenticated: true,
    isLoading: false,
  },
  online: true,
  search: { role: "ambassador", ref: "1e58357a-3901-4a83-979d-4eabd8938194" },
  membership: vi.fn(),
  submit: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => mocks.search }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/CommunityGithubAccess", () => ({
  CommunityGithubAccess: () => <button type="button">Connect GitHub</button>,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/hooks/use-online", () => ({ useOnline: () => mocks.online }));
vi.mock("@/lib/community.functions", () => ({
  resolveCommunityMembership: mocks.membership,
  submitCommunityApplication: mocks.submit,
}));

const membership = {
  verifiedGithubLogin: "existing-user",
  githubId: "202",
  referralCode: null,
  roles: [],
};

function renderApplication() {
  const client = new QueryClient();
  const Page = Route.options.component!;
  const tree = () => (
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>
  );
  const view = render(tree());
  return () => view.rerender(tree());
}

beforeEach(() => {
  mocks.online = true;
  mocks.search.role = "ambassador";
  mocks.membership.mockReset().mockResolvedValue({ status: "ready", membership });
  mocks.submit.mockReset();
});
afterEach(cleanup);

describe("community application for existing accounts", () => {
  it("recovers when community migrations are unavailable", async () => {
    mocks.membership.mockResolvedValueOnce({ status: "unavailable" });
    renderApplication();
    expect((await screen.findByRole("alert")).textContent).toMatch(/temporarily unavailable/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("button", { name: "Submit application" });
    expect(mocks.membership).toHaveBeenCalledTimes(2);
  });

  it("does not wait for a membership request offline and resumes when online", async () => {
    mocks.online = false;
    const rerender = renderApplication();
    expect(screen.getByRole("status").textContent).toMatch(/offline/i);
    expect(mocks.membership).not.toHaveBeenCalled();
    mocks.online = true;
    rerender();
    await screen.findByRole("button", { name: "Submit application" });
  });

  it("offers linking when the signed-in account has no GitHub identity", async () => {
    mocks.membership.mockResolvedValue({
      status: "ready",
      membership: { ...membership, verifiedGithubLogin: null },
    });
    renderApplication();
    await screen.findByRole("button", { name: "Connect GitHub" });
    expect(screen.queryByRole("button", { name: "Submit application" })).toBeNull();
  });

  it("credits the invitation when a historical contributor claims their badge", async () => {
    mocks.search.role = "contributor";
    mocks.membership.mockResolvedValue({
      status: "ready",
      membership: {
        ...membership,
        roles: [{ role: "contributor", acceptedAt: "2026-12-26" }],
      },
    });
    renderApplication();
    await screen.findByRole("heading", { name: /You're a DSA Studio contributor/ });
    expect(mocks.membership).toHaveBeenCalledWith(
      expect.objectContaining({ data: { referral: mocks.search.ref } }),
    );
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(
      screen.getByRole("img", { name: "DSA Studio Contributor badge" }).getAttribute("src"),
    ).toBe("/community/contributor-badge.png");
    const share = screen.getByRole("link", { name: "Share on LinkedIn" }).getAttribute("href");
    expect(new URL(share!).searchParams.get("url")).toBe(
      "https://dsa-studio-nine.vercel.app/community/badge/202/contributor",
    );
  });

  it("keeps the draft through role changes and a failed submit, then shows the active badge", async () => {
    const answer = "I will start a weekly DSA practice group on campus.";
    mocks.submit.mockRejectedValueOnce(new Error("Disconnected")).mockResolvedValueOnce({
      ok: true,
      membership: { ...membership, roles: [{ role: "ambassador", acceptedAt: "2026-12-26" }] },
    });
    const rerender = renderApplication();
    let response = await screen.findByRole<HTMLTextAreaElement>("textbox", {
      name: /Who would you bring together/,
    });
    fireEvent.change(response, { target: { value: answer } });
    mocks.search.role = "contributor";
    rerender();
    expect(
      screen.getByRole<HTMLTextAreaElement>("textbox", { name: /What would you improve/ }).value,
    ).toBe("");
    mocks.search.role = "ambassador";
    rerender();
    response = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: /Who would you bring together/,
    });
    expect(response.value).toBe(answer);

    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/draft is still here/i);
    expect(response.value).toBe(answer);
    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    await screen.findByRole("heading", { name: /You're a DSA Studio ambassador/ });
    expect(screen.getByRole("img", { name: "DSA Studio Ambassador badge" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Share on LinkedIn" })).toBeTruthy();
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(2));
    expect(mocks.submit.mock.calls[1][0].data).toMatchObject({
      role: "ambassador",
      github: "existing-user",
      referral: mocks.search.ref,
      impact: answer,
    });
  });
});
