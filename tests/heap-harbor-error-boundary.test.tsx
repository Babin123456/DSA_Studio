import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let renderAttempts = 0;
let shouldFail = true;

vi.mock("@/components/arcade/heap-harbor/HeapHarbor", () => ({
  default: () => {
    renderAttempts += 1;
    if (shouldFail) {
      throw new Error("Chunk load failed");
    }
    return <div data-testid="recovered-heap-harbor">Heap Harbor loaded</div>;
  },
}));

import { MiniGames } from "@/components/arcade/MiniGames";

describe("Heap Harbor lazy-load error boundary", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    renderAttempts = 0;
    shouldFail = true;
  });

  it("keeps the arcade available after a failed load and recovers on retry", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <main>
          <h1>Dashboard</h1>
        </main>
        <MiniGames />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: /Heap Harbor/ }));
    const alert = await within(dialog).findByRole("alert");
    expect(within(alert).getByText("Couldn’t load the game")).toBeTruthy();
    expect(within(dialog).getAllByText("Heap Harbor").length).toBeGreaterThan(0);
    expect(renderAttempts).toBeGreaterThanOrEqual(1);
    expect(document.querySelector("main h1")?.textContent).toBe("Dashboard");

    fireEvent.click(within(alert).getByRole("button", { name: "All games" }));
    expect(within(dialog).getByRole("heading", { name: "Mini games" })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: /Heap Harbor/ }));
    const alertAgain = await within(dialog).findByRole("alert");
    shouldFail = false;
    fireEvent.click(within(alertAgain).getByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByTestId("recovered-heap-harbor")).toBeTruthy();

    consoleError.mockRestore();
  });
});
