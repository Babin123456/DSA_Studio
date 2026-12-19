import { describe, expect, it, vi } from "vitest";
import {
  BEST_SCORE_KEY,
  BOARD_SIZE,
  canUndo,
  clearGhosts,
  continueAfterWin,
  createInitialState,
  createStateFromGrid,
  getEmptyCells,
  getHighestTile,
  hasLegalMoves,
  isBoardFull,
  move,
  BEST_SCORE_LOCK_NAME,
  readBestScore,
  restart,
  shouldConfirmRestart,
  spawnRandomTile,
  toGrid,
  undo,
  writeBestScore,
  type LockManagerLike,
  type StorageLike,
} from "@/components/arcade/game2048/engine";

function sequenceRandom(values: number[]) {
  let index = 0;
  return () => {
    const value = values[index % values.length];
    index += 1;
    return value;
  };
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
  return { map, storage };
}

describe("2048 pure engine", () => {
  it("starts with two randomly positioned tiles valued 2 or 4", () => {
    const state = createInitialState({ random: sequenceRandom([0, 0.1, 0.99, 0.95]) });
    expect(state.tiles).toHaveLength(2);
    expect(state.score).toBe(0);
    expect(state.bestScore).toBe(0);
    expect(state.won).toBe(false);
    expect(state.over).toBe(false);
    expect(state.previous).toBeNull();
    expect(state.tiles.map((t) => t.value)).toEqual([2, 4]);
    const coords = new Set(state.tiles.map((t) => `${t.row},${t.col}`));
    expect(coords.size).toBe(2);
    for (const tile of state.tiles) {
      expect(tile.row).toBeGreaterThanOrEqual(0);
      expect(tile.row).toBeLessThan(BOARD_SIZE);
      expect(tile.col).toBeGreaterThanOrEqual(0);
      expect(tile.col).toBeLessThan(BOARD_SIZE);
      expect([2, 4]).toContain(tile.value);
    }
  });

  it("handles tricky single-merge rules when moving left", () => {
    const state = createStateFromGrid([
      [2, 2, 2, 2],
      [2, 2, 4, 0],
      [2, 2, 2, 0],
      [0, 0, 0, 0],
    ]);
    // Spawn into the last empty cell (3,3) so rows 0-2 remain exact for assertions.
    const next = move(state, "left", sequenceRandom([0.999, 0.0]));
    const grid = toGrid(next);
    expect(grid[0]).toEqual([4, 4, 0, 0]);
    expect(grid[1]).toEqual([4, 4, 0, 0]);
    expect(grid[2]).toEqual([4, 2, 0, 0]);
    expect(next.score).toBe(16);
    expect(next.lastGain).toBe(16);
    expect(next.ghosts).toHaveLength(8);
  });

  it("handles equivalent tricky merge rules when moving right", () => {
    const state = createStateFromGrid([
      [2, 2, 2, 2],
      [0, 4, 2, 2],
      [0, 2, 2, 2],
      [0, 0, 0, 0],
    ]);
    const next = move(state, "right", sequenceRandom([0.999, 0.0]));
    const grid = toGrid(next);
    expect(grid[0]).toEqual([0, 0, 4, 4]);
    expect(grid[1]).toEqual([0, 0, 4, 4]);
    expect(grid[2]).toEqual([0, 0, 2, 4]);
    expect(next.score).toBe(16);
  });

  it("handles equivalent tricky merge rules when moving up", () => {
    const state = createStateFromGrid([
      [2, 2, 2, 0],
      [2, 2, 2, 0],
      [2, 4, 2, 0],
      [2, 0, 0, 0],
    ]);
    const next = move(state, "up", sequenceRandom([0.999, 0.0]));
    const grid = toGrid(next);
    expect([grid[0][0], grid[1][0], grid[2][0], grid[3][0]]).toEqual([4, 4, 0, 0]);
    expect([grid[0][1], grid[1][1], grid[2][1], grid[3][1]]).toEqual([4, 4, 0, 0]);
    expect([grid[0][2], grid[1][2], grid[2][2], grid[3][2]]).toEqual([4, 2, 0, 0]);
    expect(next.score).toBe(16);
  });

  it("handles equivalent tricky merge rules when moving down", () => {
    const state = createStateFromGrid([
      [2, 0, 0, 0],
      [2, 4, 2, 0],
      [2, 2, 2, 0],
      [2, 2, 2, 0],
    ]);
    // 10 empty cells remain after merging: row-major index 3 is (0,3), keeping cols 0-2 exact.
    const next = move(state, "down", sequenceRandom([0.35, 0.0]));
    const grid = toGrid(next);
    expect([grid[0][0], grid[1][0], grid[2][0], grid[3][0]]).toEqual([0, 0, 4, 4]);
    expect([grid[0][1], grid[1][1], grid[2][1], grid[3][1]]).toEqual([0, 0, 4, 4]);
    expect([grid[0][2], grid[1][2], grid[2][2], grid[3][2]]).toEqual([0, 0, 2, 4]);
    expect(next.score).toBe(16);
  });

  it("ignores no-op moves without spawning, scoring, or overwriting undo history", () => {
    const initial = createStateFromGrid([
      [2, 4, 0, 0],
      [8, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const valid = move(initial, "right", sequenceRandom([0.0, 0.0]));
    expect(valid).not.toBe(initial);
    expect(valid.moveCount).toBe(1);
    const snapshot = valid.previous;

    const noop = move(valid, "up", sequenceRandom([0.0, 0.0]));
    expect(noop).toBe(valid);
    expect(noop.tiles).toHaveLength(valid.tiles.length);
    expect(noop.moveCount).toBe(1);
    expect(noop.previous).toBe(snapshot);

    // Explicitly check a board completely locked on the left side.
    const leftLocked = createStateFromGrid([
      [2, 4, 8, 16],
      [4, 8, 0, 0],
      [2, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const leftSpy = vi.fn(() => 0.5);
    expect(move(leftLocked, "left", leftSpy)).toBe(leftLocked);
    expect(leftSpy).not.toHaveBeenCalled();
  });

  it("never spawns when the board is full", () => {
    const full = createStateFromGrid([
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 2],
    ]);
    expect(isBoardFull(full.tiles)).toBe(true);
    expect(getEmptyCells(full.tiles)).toHaveLength(0);
    const result = spawnRandomTile(full.tiles, full.nextId, () => 0.2);
    expect(result.spawned).toBeNull();
    expect(result.tiles).toHaveLength(16);
    expect(result.nextId).toBe(full.nextId);
  });

  it("detects win at 2048, blocks hidden moves until continue, and allows play past 2048", () => {
    const state = createStateFromGrid([
      [1024, 1024, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const won = move(state, "left", sequenceRandom([0.999, 0.0]));
    expect(won.won).toBe(true);
    expect(won.keepPlaying).toBe(false);
    expect(won.score).toBe(2048);
    expect(won.bestScore).toBe(2048);
    expect(getHighestTile(won.tiles)).toBe(2048);

    // Moves are paused while win overlay is active.
    expect(move(won, "right", sequenceRandom([0.0, 0.0]))).toBe(won);

    const continued = continueAfterWin(won);
    expect(continued.won).toBe(true);
    expect(continued.keepPlaying).toBe(true);
    expect(continueAfterWin(continued)).toBe(continued);

    const after = move(continued, "right", sequenceRandom([0.0, 0.0]));
    expect(after).not.toBe(continued);
    expect(after.moveCount).toBe(2);
  });

  it("detects game over only when the board is full with no adjacent merges", () => {
    const lockedGrid = [
      [2, 4, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 256],
    ];
    const locked = createStateFromGrid(lockedGrid);
    expect(hasLegalMoves(locked.tiles)).toBe(false);
    expect(locked.over).toBe(true);
    expect(move(locked, "left")).toBe(locked);

    const almostLocked = createStateFromGrid([
      [2, 4, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 128],
    ]);
    expect(hasLegalMoves(almostLocked.tiles)).toBe(true);
    expect(almostLocked.over).toBe(false);

    // Vertical-only adjacent match keeps the game alive.
    const verticalMatch = createStateFromGrid([
      [2, 4, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 16],
    ]);
    expect(hasLegalMoves(verticalMatch.tiles)).toBe(true);
    expect(verticalMatch.over).toBe(false);

    // A merge leaving 1 empty cell that gets filled with a mismatched tile triggers game over.
    const preGameOver = createStateFromGrid([
      [2, 2, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 256],
    ]);
    const finalMove = move(preGameOver, "left", sequenceRandom([0.0, 0.0]));
    expect(finalMove.score).toBe(4);
    expect(isBoardFull(finalMove.tiles)).toBe(true);
    expect(finalMove.over).toBe(true);
  });

  it("handles reaching 2048 on a move that leaves no legal moves", () => {
    const preWinLock = createStateFromGrid([
      [1024, 1024, 8, 16],
      [32, 64, 128, 256],
      [2, 4, 8, 16],
      [32, 64, 128, 256],
    ]);
    const wonAndLocked = move(preWinLock, "left", sequenceRandom([0.0, 0.0]));
    expect(wonAndLocked.won).toBe(true);
    expect(wonAndLocked.keepPlaying).toBe(false);
    expect(wonAndLocked.over).toBe(true);

    const continued = continueAfterWin(wonAndLocked);
    expect(continued.won).toBe(true);
    expect(continued.keepPlaying).toBe(true);
    expect(continued.over).toBe(true);
  });

  it("clamps out-of-range random values safely when spawning tiles", () => {
    const base = createStateFromGrid([
      [2, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    for (const badRandom of [-1, 2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = spawnRandomTile(base.tiles, base.nextId, () => badRandom);
      expect(result.spawned).not.toBeNull();
      expect(result.spawned!.row).toBeGreaterThanOrEqual(0);
      expect(result.spawned!.row).toBeLessThan(BOARD_SIZE);
      expect(result.spawned!.col).toBeGreaterThanOrEqual(0);
      expect(result.spawned!.col).toBeLessThan(BOARD_SIZE);
      expect([2, 4]).toContain(result.spawned!.value);
    }
  });

  it("restores the previous board, score, and flags on undo while preserving bestScore", () => {
    const start = createStateFromGrid(
      [
        [1024, 1024, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      { score: 500, bestScore: 500 },
    );
    expect(canUndo(start)).toBe(false);
    expect(undo(start)).toBe(start);

    const moved = move(start, "left", sequenceRandom([0.999, 0.0]));
    expect(moved.score).toBe(2548);
    expect(moved.bestScore).toBe(2548);
    expect(moved.won).toBe(true);
    expect(canUndo(moved)).toBe(true);

    const undone = undo(moved);
    expect(toGrid(undone)).toEqual(toGrid(start));
    expect(undone.score).toBe(500);
    expect(undone.bestScore).toBe(2548);
    expect(undone.won).toBe(false);
    expect(undone.over).toBe(false);
    expect(undone.moveCount).toBe(0);
    expect(undone.ghosts).toEqual([]);
    expect(canUndo(undone)).toBe(false);
  });

  it("resets board, score, win/over flags, and undo history on restart while keeping bestScore", () => {
    const played = move(
      createStateFromGrid([
        [1024, 1024, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]),
      "left",
      sequenceRandom([0.999, 0.0]),
    );
    expect(shouldConfirmRestart(played)).toBe(true);
    const fresh = restart(played, sequenceRandom([0.0, 0.0, 0.5, 0.0]));
    expect(fresh.tiles).toHaveLength(2);
    expect(fresh.score).toBe(0);
    expect(fresh.bestScore).toBe(2048);
    expect(fresh.moveCount).toBe(0);
    expect(fresh.won).toBe(false);
    expect(fresh.keepPlaying).toBe(false);
    expect(fresh.over).toBe(false);
    expect(fresh.previous).toBeNull();
    expect(shouldConfirmRestart(fresh)).toBe(false);
  });

  it("clears ghosts immutably without unnecessary object allocations", () => {
    const base = createStateFromGrid([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    expect(clearGhosts(base)).toBe(base);
    const moved = move(base, "left", sequenceRandom([0.999, 0.0]));
    expect(moved.ghosts.length).toBeGreaterThan(0);
    const cleared = clearGhosts(moved);
    expect(cleared.ghosts).toEqual([]);
    expect(moved.ghosts.length).toBeGreaterThan(0);
    expect(clearGhosts(cleared)).toBe(cleared);
  });

  it("persists and validates best score and handles storage errors gracefully", async () => {
    const { map, storage } = makeMemoryStorage();
    expect(readBestScore(storage)).toBe(0);
    expect(await writeBestScore(4096, storage, null)).toEqual({ saved: true, bestScore: 4096 });
    expect(map.get(BEST_SCORE_KEY)).toBe("4096");
    expect(readBestScore(storage)).toBe(4096);

    for (const invalid of ["", "-10", "abc", "12.5", "Infinity", "NaN", "{}"]) {
      map.set(BEST_SCORE_KEY, invalid);
      expect(readBestScore(storage)).toBe(0);
    }

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readBestScore(throwing)).toBe(0);
    expect(await writeBestScore(128, throwing, null)).toEqual({ saved: false, bestScore: 128 });
    expect(readBestScore(null)).toBe(0);
    expect(await writeBestScore(128, null, null)).toEqual({ saved: false, bestScore: 128 });

    // Unreadable storage must fail safely without blindly overwriting an existing score.
    const setItemOnReadError = vi.fn();
    const readErrorStorage: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: setItemOnReadError,
    };
    expect(await writeBestScore(64, readErrorStorage, null)).toEqual({
      saved: false,
      bestScore: 64,
    });
    expect(setItemOnReadError).not.toHaveBeenCalled();
  });

  it("never overwrites a higher persisted best score with a lower score and repairs malformed values", async () => {
    const { map, storage } = makeMemoryStorage();
    const setItemSpy = vi.spyOn(storage, "setItem");

    expect(await writeBestScore(4096, storage, null)).toEqual({ saved: true, bestScore: 4096 });
    setItemSpy.mockClear();

    // Lower or equal score from another tab must not rewrite storage.
    expect(await writeBestScore(256, storage, null)).toEqual({ saved: true, bestScore: 4096 });
    expect(await writeBestScore(4096, storage, null)).toEqual({ saved: true, bestScore: 4096 });
    expect(map.get(BEST_SCORE_KEY)).toBe("4096");
    expect(setItemSpy).not.toHaveBeenCalled();

    // Malformed value is treated as 0 and repaired by a valid write.
    map.set(BEST_SCORE_KEY, "corrupt");
    expect(await writeBestScore(128, storage, null)).toEqual({ saved: true, bestScore: 128 });
    expect(map.get(BEST_SCORE_KEY)).toBe("128");
  });

  it("serializes concurrent best-score writes via Web Locks and falls back if locks fail", async () => {
    const { map, storage } = makeMemoryStorage();
    const events: string[] = [];
    let chain = Promise.resolve();

    const locks: LockManagerLike = {
      request: async (name, options, callback) => {
        expect(name).toBe(BEST_SCORE_LOCK_NAME);
        expect(options.mode).toBe("exclusive");
        const previous = chain;
        let release!: () => void;
        chain = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        events.push("enter");
        try {
          return await callback();
        } finally {
          events.push("exit");
          release();
        }
      },
    };

    const [first, second] = await Promise.all([
      writeBestScore(4096, storage, locks),
      writeBestScore(256, storage, locks),
    ]);
    expect(events).toEqual(["enter", "exit", "enter", "exit"]);
    expect(first).toEqual({ saved: true, bestScore: 4096 });
    expect(second).toEqual({ saved: true, bestScore: 4096 });
    expect(map.get(BEST_SCORE_KEY)).toBe("4096");

    // Higher concurrent write after a lower one updates storage cleanly.
    const [lower, higher] = await Promise.all([
      writeBestScore(5000, storage, locks),
      writeBestScore(8192, storage, locks),
    ]);
    expect(lower).toEqual({ saved: true, bestScore: 5000 });
    expect(higher).toEqual({ saved: true, bestScore: 8192 });
    expect(map.get(BEST_SCORE_KEY)).toBe("8192");

    // When LockManager.request rejects, fall back to direct best-effort write.
    const failingLocks: LockManagerLike = {
      request: () => Promise.reject(new Error("Locks unavailable")),
    };
    expect(await writeBestScore(9000, storage, failingLocks)).toEqual({
      saved: true,
      bestScore: 9000,
    });
    expect(map.get(BEST_SCORE_KEY)).toBe("9000");
  });

  it("rejects malformed grids in createStateFromGrid", () => {
    expect(() => createStateFromGrid([[2, 2]])).toThrow(RangeError);
    expect(() =>
      createStateFromGrid([
        [0, 0, 0, -2],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]),
    ).toThrow(RangeError);
  });
});
