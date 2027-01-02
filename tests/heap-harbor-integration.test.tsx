import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MiniGames } from "@/components/arcade/MiniGames";
import { HeapHarbor } from "@/components/arcade/heap-harbor/HeapHarbor";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function harbor() {
  return screen.getByTestId("heap-harbor");
}

describe("Heap Harbor in the Arcade", () => {
  it("loads only when selected and stays playable without a WebGL canvas", async () => {
    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByTestId("heap-harbor")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: /Heap Harbor/ }));
    const game = await within(dialog).findByTestId("heap-harbor");
    expect(game).toBeTruthy();
    expect(dialog.getAttribute("data-game")).toBe("heap-harbor");
    expect(dialog.querySelector("canvas")).toBeNull();
    expect(within(dialog).getByRole("tab", { name: "Practice" })).toBeTruthy();
  });

  it("supports click placement, explains an illegal swap, and confirms a legal swap", async () => {
    render(<HeapHarbor audio={false} toggleAudio={() => undefined} back={() => undefined} />);
    fireEvent.click(screen.getByRole("tab", { name: "Round 1" }));
    fireEvent.click(screen.getByTestId("heap-harbor-place-action"));
    expect(harbor().getAttribute("data-heap")).toBe("6");

    fireEvent.click(screen.getByTestId("heap-harbor-place-action"));
    expect(harbor().getAttribute("data-heap")).toBe("6,4");
    expect(screen.getByTestId("heap-harbor-message").textContent).toMatch(
      /smaller than the boat above it/,
    );

    const tree = screen.getByTestId("heap-harbor-tree");
    fireEvent.click(within(tree).getByRole("button", { name: /Berth 0,/ }));
    expect(harbor().getAttribute("data-heap")).toBe("4,6");
    expect(screen.getByTestId("heap-harbor-message").textContent).toMatch(/That swap is allowed/);

    fireEvent.click(screen.getByTestId("heap-harbor-place-action"));
    fireEvent.click(screen.getByTestId("heap-harbor-place-action"));
    expect(harbor().getAttribute("data-heap")).toBe("4,6,8,2");
    fireEvent.click(within(tree).getByRole("button", { name: /Berth 2,/ }));
    expect(screen.getByTestId("heap-harbor-message").textContent).toMatch(/not a parent and child/);
    expect(harbor().getAttribute("data-heap")).toBe("4,6,8,2");

    fireEvent.click(within(tree).getByRole("button", { name: /Berth 1,/ }));
    expect(harbor().getAttribute("data-heap")).toBe("4,2,8,6");
    fireEvent.click(within(tree).getByRole("button", { name: /Berth 0,/ }));
    expect(harbor().getAttribute("data-heap")).toBe("2,4,8,6");

    fireEvent.click(screen.getByRole("tab", { name: "Round 2" }));
    expect(harbor().getAttribute("data-heap")).toBe("1,3,2,7,4");
    fireEvent.click(within(tree).getByRole("button", { name: /Berth 0,/ }));
    fireEvent.click(within(tree).getByRole("button", { name: /Berth 1,/ }));
    expect(screen.getByTestId("heap-harbor-message").textContent).toMatch(
      /parent boat needs a priority that is smaller or the same/,
    );
    expect(harbor().getAttribute("data-heap")).toBe("1,3,2,7,4");
  });

  it("activates the focused berth on Enter instead of the stored berth", () => {
    render(<HeapHarbor audio={false} toggleAudio={() => undefined} back={() => undefined} />);
    fireEvent.click(screen.getByRole("tab", { name: "Round 1" }));
    fireEvent.click(screen.getByTestId("heap-harbor-place-action"));
    fireEvent.click(screen.getByTestId("heap-harbor-place-action"));
    expect(harbor().getAttribute("data-heap")).toBe("6,4");

    const berth0 = within(screen.getByTestId("heap-harbor-tree")).getByRole("button", {
      name: /Berth 0,/,
    });
    berth0.focus();
    fireEvent.keyDown(berth0, { key: "Enter" });
    expect(harbor().getAttribute("data-heap")).toBe("4,6");
  });

  it("ignores dispatch keys when the arcade dialog itself is focused", async () => {
    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Heap Harbor/ }));
    await within(dialog).findByTestId("heap-harbor");
    fireEvent.click(within(dialog).getByRole("tab", { name: "Round 2" }));
    expect(within(dialog).getByTestId("heap-harbor").getAttribute("data-heap")).toBe("1,3,2,7,4");

    dialog.focus();
    fireEvent.keyDown(dialog, { key: "x" });
    expect(within(dialog).getByTestId("heap-harbor").getAttribute("data-heap")).toBe("1,3,2,7,4");
  });

  it("moves focus between round tabs with arrow keys", () => {
    render(<HeapHarbor audio={false} toggleAudio={() => undefined} back={() => undefined} />);
    const practice = screen.getByRole("tab", { name: "Practice" });
    practice.focus();
    fireEvent.keyDown(practice, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Round 1" }));
    expect(screen.getByRole("tab", { name: "Practice" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    fireEvent.keyDown(screen.getByRole("tab", { name: "Round 1" }), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(practice);
  });

  it("starts arrow navigation from the DOM-focused berth", () => {
    render(<HeapHarbor audio={false} toggleAudio={() => undefined} back={() => undefined} />);
    fireEvent.click(screen.getByRole("tab", { name: "Round 2" }));
    expect(harbor().getAttribute("data-heap")).toBe("1,3,2,7,4");

    const berth3 = within(screen.getByTestId("heap-harbor-tree")).getByRole("button", {
      name: /Berth 3,/,
    });
    berth3.focus();
    fireEvent.keyDown(berth3, { key: "ArrowDown" });

    const tree = screen.getByTestId("heap-harbor-tree");
    expect(
      within(tree)
        .getByRole("button", { name: /Berth 3,/ })
        .getAttribute("data-focused"),
    ).toBe("true");
    expect(
      within(tree)
        .getByRole("button", { name: /Berth 1,/ })
        .getAttribute("data-focused"),
    ).toBeNull();
  });

  it("supports keyboard placement, swapping, and dispatch", () => {
    render(<HeapHarbor audio={false} toggleAudio={() => undefined} back={() => undefined} />);
    const game = harbor();
    fireEvent.keyDown(game, { key: "Enter" });
    expect(game.getAttribute("data-heap")).toBe("4");
    fireEvent.keyDown(game, { key: "Enter" });
    expect(game.getAttribute("data-heap")).toBe("4,7");
    fireEvent.keyDown(game, { key: "Enter" });
    expect(game.getAttribute("data-heap")).toBe("4,7,2");

    fireEvent.keyDown(game, { key: "ArrowUp" });
    fireEvent.keyDown(game, { key: "Enter" });
    expect(game.getAttribute("data-heap")).toBe("2,7,4");
    expect(screen.getByTestId("heap-harbor-formula").textContent).toMatch(/Berths \[2, 7, 4\]/);

    fireEvent.click(screen.getByTestId("heap-harbor-dispatch"));
    expect(game.getAttribute("data-heap")).toBe("4,7");
    expect(screen.getByTestId("heap-harbor-status").textContent).toMatch(/1 sailed/);
  });

  it("returns to the picker without losing the current workspace", async () => {
    render(
      <div>
        <main>
          <h1>Dashboard</h1>
          <p>Current workspace stays mounted</p>
        </main>
        <MiniGames />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Heap Harbor/ }));
    await within(dialog).findByTestId("heap-harbor");
    fireEvent.click(within(dialog).getByTestId("heap-harbor-place-action"));
    expect(within(dialog).getByTestId("heap-harbor").getAttribute("data-heap")).toBe("4");

    fireEvent.click(within(dialog).getByRole("button", { name: "All games" }));
    expect(within(dialog).getByRole("heading", { name: "Mini games" })).toBeTruthy();
    expect(document.querySelector("main h1")?.textContent).toBe("Dashboard");
    expect(document.body.textContent).toContain("Current workspace stays mounted");
    expect(within(dialog).queryByTestId("heap-harbor")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close mini games" }));
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
    expect(screen.getByText("Current workspace stays mounted")).toBeTruthy();
  });
});
