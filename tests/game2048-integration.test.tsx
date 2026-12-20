import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MiniGames } from "@/components/arcade/MiniGames";
import { gameOrder, games } from "@/components/arcade/catalog";
import { Game2048 } from "@/components/arcade/game2048/Game2048";
import { BEST_SCORE_KEY, createStateFromGrid, move } from "@/components/arcade/game2048/engine";

function sequenceRandom(values: number[]) {
  let index = 0;
  return () => {
    const value = values[index % values.length];
    index += 1;
    return value;
  };
}

function getTileValues(board: HTMLElement): number[] {
  return Array.from(board.querySelectorAll<HTMLElement>("[data-tile-id]")).map((el) =>
    Number(el.dataset.value),
  );
}

function getGridFromDom(board: HTMLElement): number[][] {
  const grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const el of board.querySelectorAll<HTMLElement>("[data-tile-id]")) {
    grid[Number(el.dataset.row)][Number(el.dataset.col)] = Number(el.dataset.value);
  }
  return grid;
}

describe("2048 component and Arcade integration", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("preserves explicit Arcade game order with 2048 placed deliberately last", async () => {
    expect(gameOrder).toEqual(["farm", "bloom", "rush", "stack", "2048", "heap-harbor"]);
    expect(new Set(gameOrder)).toEqual(new Set(Object.keys(games)));

    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");
    const cards = Array.from(dialog.querySelectorAll<HTMLButtonElement>(".arcade-card"));
    const names = cards.map((card) => card.querySelector("strong")?.textContent);
    expect(names).toEqual([
      "Pocket Earth",
      "Bubble Bloom",
      "Neon Rush",
      "Sky Stack",
      "2048",
      "Heap Harbor",
    ]);
  });

  it("handles rapid consecutive moves within the same tick without dropping state", () => {
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        initialState={start}
        random={sequenceRandom([0.999, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    act(() => {
      fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
      fireEvent.keyDown(board, { key: "ArrowRight", code: "ArrowRight" });
    });
    expect(screen.getByTestId("score-value").textContent).toBe("4");
    expect(getGridFromDom(board)[0][3]).toBe(4);
    expect(getTileValues(board)).toHaveLength(3);
  });

  it("opens 2048 from the Arcade without mounting a WebGL canvas", async () => {
    render(<MiniGames />);
    fireEvent.click(screen.getByRole("button", { name: "Mini games" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Mini games" })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: /2048/ }));
    const board = await within(dialog).findByTestId("game2048-board");
    expect(board).toBeTruthy();
    expect(dialog.getAttribute("data-game")).toBe("2048");
    expect(dialog.querySelector("canvas")).toBeNull();
    expect(getTileValues(board)).toHaveLength(2);
    expect(within(dialog).getByRole("button", { name: "Undo" })).toHaveProperty("disabled", true);
  });

  it("supports keyboard Arrow/WASD moves, prevents arrow scrolling, and ignores inputs", () => {
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    render(
      <div>
        <input aria-label="Unrelated input" />
        <Game2048
          audio={false}
          toggleAudio={vi.fn()}
          back={vi.fn()}
          initialState={start}
          random={sequenceRandom([0.999, 0.0])}
        />
      </div>,
    );
    const board = screen.getByTestId("game2048-board");
    const arrowLeft = new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      code: "ArrowLeft",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      board.dispatchEvent(arrowLeft);
    });
    expect(arrowLeft.defaultPrevented).toBe(true);
    expect(screen.getByTestId("score-value").textContent).toBe("4");
    expect(screen.getByTestId("best-score-value").textContent).toBe("4");
    expect(getGridFromDom(board)[0]).toEqual([4, 0, 0, 0]);

    // Typing WASD inside an unrelated input must not move the board.
    const input = screen.getByLabelText("Unrelated input");
    fireEvent.keyDown(input, { key: "d", code: "KeyD" });
    expect(getGridFromDom(board)[0]).toEqual([4, 0, 0, 0]);

    // WASD outside inputs moves tiles.
    fireEvent.keyDown(board, { key: "d", code: "KeyD" });
    expect(getGridFromDom(board)[0][3]).toBe(4);
  });

  it("prevents scrolling on repeated directional keys without repeating moves and preserves modifiers", () => {
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    render(
      <div>
        <input aria-label="Unrelated input" />
        <Game2048
          audio={false}
          toggleAudio={vi.fn()}
          back={vi.fn()}
          initialState={start}
          random={sequenceRandom([0.999, 0.0])}
        />
      </div>,
    );
    const board = screen.getByTestId("game2048-board");
    const gridBefore = getGridFromDom(board);

    for (const init of [
      { key: "ArrowDown", code: "ArrowDown" },
      { key: "ArrowUp", code: "ArrowUp" },
      { key: "ArrowLeft", code: "ArrowLeft" },
      { key: "d", code: "KeyD" },
    ]) {
      const repeated = new KeyboardEvent("keydown", {
        ...init,
        repeat: true,
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        board.dispatchEvent(repeated);
      });
      expect(repeated.defaultPrevented).toBe(true);
      expect(getGridFromDom(board)).toEqual(gridBefore);
      expect(screen.getByTestId("score-value").textContent).toBe("0");
    }

    for (const mod of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      const modified = new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        code: "ArrowLeft",
        ...mod,
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        board.dispatchEvent(modified);
      });
      expect(modified.defaultPrevented).toBe(false);
      expect(getGridFromDom(board)).toEqual(gridBefore);
    }

    const input = screen.getByLabelText("Unrelated input");
    const repeatedInInput = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      code: "ArrowDown",
      repeat: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      input.dispatchEvent(repeatedInInput);
    });
    expect(repeatedInInput.defaultPrevented).toBe(false);
    expect(getGridFromDom(board)).toEqual(gridBefore);
  });

  it("exposes active tile positions and values to screen readers while hiding ghost tiles", () => {
    vi.useFakeTimers();
    try {
      const start = createStateFromGrid([
        [2, 0, 0, 2],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]);
      render(
        <Game2048
          audio={false}
          toggleAudio={vi.fn()}
          back={vi.fn()}
          initialState={start}
          random={sequenceRandom([0.999, 0.0])}
        />,
      );
      const board = screen.getByTestId("game2048-board");
      const activeA = board.querySelector<HTMLElement>('[data-tile-id="1"]')!;
      const activeB = board.querySelector<HTMLElement>('[data-tile-id="2"]')!;
      expect(activeA.querySelector(".sr-only")?.textContent).toBe("Row 1, column 1: 2");
      expect(activeB.querySelector(".sr-only")?.textContent).toBe("Row 1, column 4: 2");
      expect(activeA.querySelector(".game2048-tile-inner")?.getAttribute("aria-hidden")).toBe(
        "true",
      );

      act(() => {
        fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
      });

      const ghosts = Array.from(board.querySelectorAll<HTMLElement>('[data-ghost="true"]'));
      expect(ghosts).toHaveLength(2);
      for (const ghost of ghosts) {
        expect(ghost.getAttribute("aria-hidden")).toBe("true");
        expect(ghost.querySelector(".sr-only")).toBeNull();
      }
      const merged = board.querySelector<HTMLElement>('[data-value="4"]')!;
      expect(merged.querySelector(".sr-only")?.textContent).toBe("Row 1, column 1: 4");
      expect(merged.querySelector(".game2048-tile-inner")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves DOM identity across merges so source tiles can slide before ghosts clear", () => {
    vi.useFakeTimers();
    try {
      const start = createStateFromGrid([
        [2, 0, 0, 2],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]);
      render(
        <Game2048
          audio={false}
          toggleAudio={vi.fn()}
          back={vi.fn()}
          initialState={start}
          random={sequenceRandom([0.999, 0.0])}
        />,
      );
      const board = screen.getByTestId("game2048-board");
      const tileA = board.querySelector<HTMLElement>('[data-tile-id="1"]');
      const tileB = board.querySelector<HTMLElement>('[data-tile-id="2"]');
      expect(tileA).not.toBeNull();
      expect(tileB).not.toBeNull();
      expect(tileB!.style.getPropertyValue("--col")).toBe("3");

      act(() => {
        fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
      });

      // The exact DOM nodes remain mounted as ghost tiles moved to destination column 0.
      expect(tileA!.isConnected).toBe(true);
      expect(tileB!.isConnected).toBe(true);
      expect(tileA!.dataset.ghost).toBe("true");
      expect(tileB!.dataset.ghost).toBe("true");
      expect(tileB!.style.getPropertyValue("--col")).toBe("0");

      // Ghosts clear cleanly after the slide window completes.
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(board.querySelectorAll('[data-ghost="true"]')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("supports undo, restart confirmation, Tab focus trapping, Escape repeat guard, and focus restoration", async () => {
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const registerEscapeMock = vi.fn<(handler: ((repeat: boolean) => boolean) | null) => void>();
    render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        registerEscape={registerEscapeMock}
        initialState={start}
        random={sequenceRandom([0.999, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
    expect(screen.getByTestId("score-value").textContent).toBe("4");

    // Undo restores previous board and score while preserving best score.
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByTestId("score-value").textContent).toBe("0");
    expect(screen.getByTestId("best-score-value").textContent).toBe("4");
    expect(screen.getByRole("button", { name: "Undo" })).toHaveProperty("disabled", true);

    // Move again and open restart AlertDialog.
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    const alertDialog = screen.getByRole("alertdialog");
    expect(alertDialog).toBeTruthy();
    const cancelBtn = within(alertDialog).getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(cancelBtn);
    // Background controls are hidden from the accessibility tree and disabled while modal is open.
    expect(screen.queryByRole("button", { name: "New game" })).toBeNull();
    expect(screen.getByRole("button", { name: "New game", hidden: true })).toHaveProperty(
      "disabled",
      true,
    );

    // Registered Escape handler cancels confirmation and suppresses held Escape repeats until keyup.
    const latestEscapeHandler = registerEscapeMock.mock.calls.at(-1)?.[0];
    expect(latestEscapeHandler).toBeDefined();
    act(() => {
      expect(latestEscapeHandler!(false)).toBe(true);
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(latestEscapeHandler!(true)).toBe(true);
    fireEvent.keyUp(window, { key: "Escape" });
    expect(latestEscapeHandler!(false)).toBe(false);
    expect(screen.getByTestId("score-value").textContent).toBe("4");

    // Confirming restart resets score and board while preserving best score and clearing isNewBest.
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm new game" }));
    expect(screen.getByTestId("score-value").textContent).toBe("0");
    expect(screen.getByTestId("best-score-value").textContent).toBe("4");
    expect(getTileValues(board)).toHaveLength(2);
    await waitFor(() => {
      expect(document.activeElement).toBe(board);
    });
  });

  it("does not mark a tied score as a new best after restarting and restores best score on remount", () => {
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const { unmount } = render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        initialState={start}
        random={sequenceRandom([0.999, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    const bestCard = () => screen.getByTestId("best-score-value").closest("[data-best]");
    expect(bestCard()).toBeNull();

    // First game sets a new best of 4.
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
    expect(screen.getByTestId("best-score-value").textContent).toBe("4");
    expect(bestCard()).not.toBeNull();

    // Restart with deterministic spawn producing [2, 2] so merging ties 4 without beating it.
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm new game" }));
    expect(bestCard()).toBeNull();
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
    expect(screen.getByTestId("score-value").textContent).toBe("4");
    expect(bestCard()).toBeNull();
    unmount();

    // Remount without initialState reads persisted best score from localStorage.
    localStorage.setItem(BEST_SCORE_KEY, "128");
    render(<Game2048 audio={false} toggleAudio={vi.fn()} back={vi.fn()} />);
    expect(screen.getByTestId("best-score-value").textContent).toBe("128");
  });

  it("handles win state, continue playing, and game-over recovery", async () => {
    const nearWin = createStateFromGrid([
      [1024, 1024, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const { unmount } = render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        initialState={nearWin}
        random={sequenceRandom([0.999, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
    expect(screen.getByText("You reached 2048!")).toBeTruthy();
    await waitFor(() => {
      expect(localStorage.getItem(BEST_SCORE_KEY)).toBe("2048");
    });

    fireEvent.click(screen.getByRole("button", { name: "Keep playing" }));
    expect(screen.queryByText("You reached 2048!")).toBeNull();
    fireEvent.keyDown(board, { key: "ArrowRight", code: "ArrowRight" });
    expect(getGridFromDom(board)[0][3]).toBe(2048);
    unmount();

    // Game over state with undo recovery and instant Play again.
    const preOver = createStateFromGrid([
      [2, 2, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 256],
    ]);
    const overState = move(preOver, "left", sequenceRandom([0.0, 0.0]));
    render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        initialState={overState}
        random={sequenceRandom([0.0, 0.0, 0.5, 0.0])}
      />,
    );
    expect(screen.getByText("Game over")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo last move" }));
    expect(screen.queryByText("Game over")).toBeNull();
    fireEvent.keyDown(screen.getByTestId("game2048-board"), {
      key: "ArrowLeft",
      code: "ArrowLeft",
    });
    expect(screen.getByText("Game over")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Play again" }));
    expect(screen.queryByText("Game over")).toBeNull();
    expect(screen.getByTestId("score-value").textContent).toBe("0");
  });

  it("handles pointer swipes in all four directions and ignores short taps", () => {
    const start = createStateFromGrid([
      [2, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        initialState={start}
        random={sequenceRandom([0.0, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    const dispatchPointer = (
      type: "pointerdown" | "pointerup",
      x: number,
      y: number,
      pointerId: number,
    ) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: x,
        clientY: y,
      });
      Object.defineProperties(event, {
        pointerId: { value: pointerId },
        isPrimary: { value: true },
        pointerType: { value: "touch" },
      });
      act(() => {
        board.dispatchEvent(event);
      });
    };
    const swipe = (x1: number, y1: number, x2: number, y2: number, id = 1) => {
      dispatchPointer("pointerdown", x1, y1, id);
      dispatchPointer("pointerup", x2, y2, id);
    };

    // Short micro-tap does not move.
    swipe(100, 100, 110, 108, 1);
    expect(getGridFromDom(board)[0][0]).toBe(2);
    expect(getTileValues(board)).toHaveLength(1);

    // Swipe right moves 2 to (0,3) and spawns 2 at (0,0).
    swipe(50, 100, 140, 100, 2);
    expect(getGridFromDom(board)[0]).toEqual([2, 0, 0, 2]);

    // Swipe down moves both 2s to row 3 and spawns 2 at (0,0).
    swipe(100, 40, 100, 130, 3);
    expect(getGridFromDom(board)[3]).toEqual([2, 0, 0, 2]);
    expect(getGridFromDom(board)[0][0]).toBe(2);

    // Swipe left merges bottom row 2+2 -> 4 at (3,0), score becomes 4.
    swipe(140, 100, 50, 100, 4);
    expect(getGridFromDom(board)[3][0]).toBe(4);
    expect(screen.getByTestId("score-value").textContent).toBe("4");

    // Swipe up slides 4 upward into col 0.
    swipe(100, 140, 100, 50, 5);
    expect(getGridFromDom(board)[1][0]).toBe(4);

    // A second pointer starting mid-swipe must not overwrite the active swipe.
    const countBefore = getTileValues(board).length;
    dispatchPointer("pointerdown", 100, 100, 6);
    dispatchPointer("pointerdown", 100, 100, 7);
    dispatchPointer("pointerup", 20, 100, 7);
    expect(getTileValues(board)).toHaveLength(countBefore);
    dispatchPointer("pointerup", 180, 100, 6);
    expect(getGridFromDom(board)[1][3]).toBe(4);
  });

  it("retries best-score persistence after a failed write and clears the warning", async () => {
    let failWrites = true;
    const originalSetItem = Storage.prototype.setItem;
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (failWrites) throw new Error("QuotaExceededError");
      originalSetItem.call(this, key, value);
    });
    const toggleAudio = vi.fn();
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    render(
      <Game2048
        audio={false}
        toggleAudio={toggleAudio}
        back={vi.fn()}
        initialState={start}
        random={sequenceRandom([0.999, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
    await waitFor(() => {
      expect(
        screen.getByText("Storage unavailable · Best score lasts for this session"),
      ).toBeTruthy();
    });
    expect(setItem).toHaveBeenCalled();

    // Storage recovers; next valid move retries persisting the same best score of 4.
    failWrites = false;
    fireEvent.keyDown(board, { key: "ArrowRight", code: "ArrowRight" });
    await waitFor(() => {
      expect(
        screen.queryByText("Storage unavailable · Best score lasts for this session"),
      ).toBeNull();
    });
    expect(localStorage.getItem(BEST_SCORE_KEY)).toBe("4");

    fireEvent.click(screen.getByRole("button", { name: "Game sound" }));
    expect(toggleAudio).toHaveBeenCalledTimes(1);
  });

  it("reconciles displayed best score and baselineBest when another tab stores a higher score", async () => {
    const start = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    render(
      <Game2048
        audio={false}
        toggleAudio={vi.fn()}
        back={vi.fn()}
        initialState={start}
        random={sequenceRandom([0.999, 0.0])}
      />,
    );
    const board = screen.getByTestId("game2048-board");
    const bestCard = () => screen.getByTestId("best-score-value").closest("[data-best]");

    // Simulate another tab raising the persisted best score after this tab mounted.
    localStorage.setItem(BEST_SCORE_KEY, "512");
    fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });

    await waitFor(() => {
      expect(screen.getByTestId("best-score-value").textContent).toBe("512");
    });
    expect(bestCard()).toBeNull();
    expect(localStorage.getItem(BEST_SCORE_KEY)).toBe("512");

    // Subsequent lower scoring keeps the reconciled best score and baseline intact.
    fireEvent.keyDown(board, { key: "ArrowRight", code: "ArrowRight" });
    expect(screen.getByTestId("score-value").textContent).toBe("4");
    expect(screen.getByTestId("best-score-value").textContent).toBe("512");
    expect(bestCard()).toBeNull();
  });

  it("keeps the latest board and reconciled best score when a move races with delayed persistence", async () => {
    const originalLocksDescriptor = Object.getOwnPropertyDescriptor(navigator, "locks");
    const pendingLocks: Array<{ release: () => void; done: Promise<void> }> = [];
    const mockLocks = {
      request: async (
        _name: string,
        _options: { mode?: "exclusive" | "shared" },
        callback: () => Promise<unknown> | unknown,
      ) => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        let markDone!: () => void;
        const done = new Promise<void>((resolve) => {
          markDone = resolve;
        });
        pendingLocks.push({ release, done });
        await gate;
        try {
          return await callback();
        } finally {
          markDone();
        }
      },
    };
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: mockLocks,
    });

    try {
      const start = createStateFromGrid([
        [2, 2, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]);
      render(
        <Game2048
          audio={false}
          toggleAudio={vi.fn()}
          back={vi.fn()}
          initialState={start}
          random={sequenceRandom([0.999, 0.0])}
        />,
      );
      const board = screen.getByTestId("game2048-board");
      const bestCard = () => screen.getByTestId("best-score-value").closest("[data-best]");

      // Move 1 merges 2+2 -> 4 and starts a delayed best-score persistence request.
      fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
      expect(pendingLocks).toHaveLength(1);
      expect(screen.getByTestId("score-value").textContent).toBe("4");
      expect(getGridFromDom(board)[0]).toEqual([4, 0, 0, 0]);

      // Another tab records a higher best score while Move 1's lock is still pending.
      localStorage.setItem(BEST_SCORE_KEY, "512");

      // Move 2 runs before persistence resolves and must not be overwritten by the delayed update.
      fireEvent.keyDown(board, { key: "ArrowRight", code: "ArrowRight" });
      const latestGrid = getGridFromDom(board);
      expect(latestGrid[0]).toEqual([0, 0, 0, 4]);
      expect(pendingLocks).toHaveLength(2);

      // Release both pending lock requests and wait for reconciliation to settle.
      await act(async () => {
        for (const entry of pendingLocks) entry.release();
        await Promise.all(pendingLocks.map((entry) => entry.done));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(getGridFromDom(board)).toEqual(latestGrid);
      expect(screen.getByTestId("score-value").textContent).toBe("4");
      expect(screen.getByTestId("best-score-value").textContent).toBe("512");
      expect(bestCard()).toBeNull();
      expect(localStorage.getItem(BEST_SCORE_KEY)).toBe("512");
    } finally {
      if (originalLocksDescriptor) {
        Object.defineProperty(navigator, "locks", originalLocksDescriptor);
      } else {
        Reflect.deleteProperty(navigator, "locks");
      }
    }
  });

  it("does not let a synchronous move clobber a higher best score resolved in the same batch", async () => {
    const originalLocksDescriptor = Object.getOwnPropertyDescriptor(navigator, "locks");
    let release!: () => void;
    let markDone!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const done = new Promise<void>((resolve) => {
      markDone = resolve;
    });
    const mockLocks = {
      request: async (
        _name: string,
        _options: { mode?: "exclusive" | "shared" },
        callback: () => Promise<unknown> | unknown,
      ) => {
        await gate;
        try {
          return await callback();
        } finally {
          markDone();
        }
      },
    };
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: mockLocks,
    });

    try {
      const start = createStateFromGrid([
        [2, 2, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]);
      render(
        <Game2048
          audio={false}
          toggleAudio={vi.fn()}
          back={vi.fn()}
          initialState={start}
          random={sequenceRandom([0.999, 0.0])}
        />,
      );
      const board = screen.getByTestId("game2048-board");
      const bestCard = () => screen.getByTestId("best-score-value").closest("[data-best]");

      fireEvent.keyDown(board, { key: "ArrowLeft", code: "ArrowLeft" });
      expect(getGridFromDom(board)[0]).toEqual([4, 0, 0, 0]);
      localStorage.setItem(BEST_SCORE_KEY, "512");

      // Persistence resolves and queues bestScore=512; ArrowRight fires in the same batch
      // before React commits and syncs stateRef.current.
      await act(async () => {
        release();
        await done;
        await Promise.resolve();
        await Promise.resolve();
        fireEvent.keyDown(board, { key: "ArrowRight", code: "ArrowRight" });
      });

      expect(getGridFromDom(board)[0]).toEqual([0, 0, 0, 4]);
      expect(screen.getByTestId("score-value").textContent).toBe("4");
      expect(screen.getByTestId("best-score-value").textContent).toBe("512");
      expect(bestCard()).toBeNull();
    } finally {
      if (originalLocksDescriptor) {
        Object.defineProperty(navigator, "locks", originalLocksDescriptor);
      } else {
        Reflect.deleteProperty(navigator, "locks");
      }
    }
  });
});
