import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, fireEvent, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { CardStudio } from "@/components/profile/CardStudio";
import { fetchCardStats } from "@/lib/studio-card.functions";

vi.mock("@/lib/studio-card.functions", () => ({ fetchCardStats: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  }),
}));

it("opens the card editor with current progress and supports optional platform previews", async () => {
  vi.mocked(fetchCardStats).mockResolvedValueOnce([
    { site: "GitHub", handle: "ada", value: 7, stars: 22 },
    null,
  ]);
  const onCancel = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CardStudio
        owner="local"
        name="Ada"
        stats={{ total: 100, solved: 15, activeDays: 3, currentStreak: 1, longestStreak: 2 }}
        onCancel={onCancel}
        onSaved={vi.fn()}
        onSaving={vi.fn()}
      />
    </QueryClientProvider>,
  );
  await screen.findByLabelText("GitHub ID");
  expect(screen.getByRole("button", { name: "Studio" }).getAttribute("aria-pressed")).toBe("true");
  const pick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(screen.getByRole("button", { name: "Upload photo" }));
  expect(pick).toHaveBeenCalledOnce();
  pick.mockRestore();
  expect(screen.queryByRole("spinbutton")).toBeNull();
  const github = screen.getByLabelText("GitHub ID");
  fireEvent.change(github, { target: { value: "@ada" } });
  fireEvent.change(screen.getByLabelText("CodeChef ID"), { target: { value: "other" } });
  fireEvent.click(screen.getByRole("button", { name: "Fetch stats" }));
  await screen.findByText(/Stats unavailable/);
  expect(fetchCardStats).toHaveBeenCalledWith({
    data: [
      { site: "GitHub", handle: "ada" },
      { site: "CodeChef", handle: "other" },
    ],
  });
  expect(screen.getByText(/7 repos/)).toBeTruthy();
  fireEvent.change(github, { target: { value: "different" } });
  expect(screen.queryByText(/7 repos/)).toBeNull();
  expect(screen.getByRole("button", { name: "Publish card" }).hasAttribute("disabled")).toBe(false);
  fireEvent.change(github, { target: { value: "invalid/handle" } });
  expect(screen.getByRole("button", { name: "Publish card" }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledOnce();
});
