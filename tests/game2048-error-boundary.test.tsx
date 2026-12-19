import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let renderAttempts = 0;
let shouldFail = true;

vi.mock("@/components/arcade/game2048/Game2048", () => ({
  default: () => {
    renderAttempts += 1;
    if (shouldFail) {
      throw new Error("Chunk load failed");
    }
    return <div data-testid="recovered-2048">2048 loaded</div>;
  },
}));

import { MiniGames } from "@/components/arcade/MiniGames";

describe("2048 lazy-load error boundary", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    renderAttempts = 0;
    shouldFail = true;
  });

  it("shows fallback on load failure, returns to All games, and recovers on Try again", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: /2048/ }));
    const alert = await within(dialog).findByRole("alert");
    expect(within(alert).getByText("Couldn’t load the game")).toBeTruthy();
    expect(within(alert).getByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(renderAttempts).toBeGreaterThanOrEqual(1);

    // Returning to All games works cleanly.
    fireEvent.click(within(alert).getByRole("button", { name: "All games" }));
    expect(within(dialog).getByRole("heading", { name: "Mini games" })).toBeTruthy();

    // Reopening fails once more, then Try again resets the boundary with a fresh lazy wrapper and recovers.
    fireEvent.click(within(dialog).getByRole("button", { name: /2048/ }));
    const alertAgain = await within(dialog).findByRole("alert");
    shouldFail = false;
    fireEvent.click(within(alertAgain).getByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByTestId("recovered-2048")).toBeTruthy();

    consoleError.mockRestore();
  });
});
