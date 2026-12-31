export const BOARD_SIZE = 4;
export const WIN_TILE = 2048;
export const BEST_SCORE_KEY = "dsa-studio:2048:best-score:v1";
export const BEST_SCORE_LOCK_NAME = "dsa-studio:2048:best-score:v1";

export type Direction = "up" | "down" | "left" | "right";
export type RandomFn = () => number;
export type StorageLike = Pick<Storage, "getItem" | "setItem">;

export interface LockManagerLike {
  request<T>(
    name: string,
    options: { mode?: "exclusive" | "shared" },
    callback: () => Promise<T> | T,
  ): Promise<T>;
}

export interface BestScoreWriteResult {
  readonly saved: boolean;
  readonly bestScore: number;
}

export interface Tile {
  readonly id: number;
  readonly value: number;
  readonly row: number;
  readonly col: number;
  readonly merged?: boolean;
  readonly isNew?: boolean;
}

export interface GhostTile {
  readonly id: number;
  readonly value: number;
  readonly row: number;
  readonly col: number;
}

export interface GameSnapshot {
  readonly tiles: readonly Tile[];
  readonly score: number;
  readonly won: boolean;
  readonly keepPlaying: boolean;
  readonly over: boolean;
  readonly moveCount: number;
  readonly nextId: number;
}

export interface GameState {
  readonly tiles: readonly Tile[];
  readonly ghosts: readonly GhostTile[];
  readonly score: number;
  readonly bestScore: number;
  readonly lastGain: number;
  readonly moveCount: number;
  readonly won: boolean;
  readonly keepPlaying: boolean;
  readonly over: boolean;
  readonly nextId: number;
  readonly previous: GameSnapshot | null;
}

export interface InitialStateOptions {
  bestScore?: number;
  random?: RandomFn;
}

export interface GridStateOptions {
  score?: number;
  bestScore?: number;
  won?: boolean;
  keepPlaying?: boolean;
  moveCount?: number;
  previous?: GameSnapshot | null;
}

interface Coord {
  readonly row: number;
  readonly col: number;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.999999999999, Math.max(0, value));
}

function sanitizeScore(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return 0;
  return value;
}

function settleTiles(tiles: readonly Tile[]): Tile[] {
  return tiles.map(({ id, value, row, col }) => ({ id, value, row, col }));
}

function getLineCoords(direction: Direction, lineIndex: number): Coord[] {
  const coords: Coord[] = [];
  for (let offset = 0; offset < BOARD_SIZE; offset++) {
    switch (direction) {
      case "left":
        coords.push({ row: lineIndex, col: offset });
        break;
      case "right":
        coords.push({ row: lineIndex, col: BOARD_SIZE - 1 - offset });
        break;
      case "up":
        coords.push({ row: offset, col: lineIndex });
        break;
      case "down":
        coords.push({ row: BOARD_SIZE - 1 - offset, col: lineIndex });
        break;
    }
  }
  return coords;
}

export function createEmptyGrid(): number[][] {
  return Array.from({ length: BOARD_SIZE }, () => Array<number>(BOARD_SIZE).fill(0));
}

export function tilesToGrid(tiles: readonly Tile[]): number[][] {
  const grid = createEmptyGrid();
  for (const tile of tiles) {
    if (tile.row >= 0 && tile.row < BOARD_SIZE && tile.col >= 0 && tile.col < BOARD_SIZE) {
      grid[tile.row][tile.col] = tile.value;
    }
  }
  return grid;
}

export function toGrid(state: GameState): number[][] {
  return tilesToGrid(state.tiles);
}

export function getEmptyCells(tiles: readonly Tile[]): Coord[] {
  const occupied = new Set(tiles.map((tile) => `${tile.row},${tile.col}`));
  const empty: Coord[] = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (!occupied.has(`${row},${col}`)) empty.push({ row, col });
    }
  }
  return empty;
}

export function isBoardFull(tiles: readonly Tile[]): boolean {
  return getEmptyCells(tiles).length === 0;
}

export function hasLegalMoves(tiles: readonly Tile[]): boolean {
  if (!isBoardFull(tiles)) return true;
  const grid = tilesToGrid(tiles);
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const value = grid[row][col];
      if (col + 1 < BOARD_SIZE && grid[row][col + 1] === value) return true;
      if (row + 1 < BOARD_SIZE && grid[row + 1][col] === value) return true;
    }
  }
  return false;
}

export function getHighestTile(tiles: readonly Tile[]): number {
  let max = 0;
  for (const tile of tiles) {
    if (tile.value > max) max = tile.value;
  }
  return max;
}

export function spawnRandomTile(
  tiles: readonly Tile[],
  nextId: number,
  random: RandomFn = Math.random,
): { tiles: Tile[]; nextId: number; spawned: Tile | null } {
  const empty = getEmptyCells(tiles);
  if (empty.length === 0) {
    return { tiles: tiles.slice(), nextId, spawned: null };
  }
  const index = Math.floor(clampUnit(random()) * empty.length);
  const coord = empty[index];
  const value = clampUnit(random()) < 0.9 ? 2 : 4;
  const spawned: Tile = {
    id: nextId,
    value,
    row: coord.row,
    col: coord.col,
    isNew: true,
  };
  return {
    tiles: [...tiles, spawned],
    nextId: nextId + 1,
    spawned,
  };
}

export function createStateFromGrid(
  grid: readonly (readonly number[])[],
  options: GridStateOptions = {},
): GameState {
  if (grid.length !== BOARD_SIZE || grid.some((row) => row.length !== BOARD_SIZE)) {
    throw new RangeError(`Expected a ${BOARD_SIZE}x${BOARD_SIZE} grid.`);
  }
  const tiles: Tile[] = [];
  let nextId = 1;
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const value = grid[row][col];
      if (value === 0) continue;
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(`Invalid tile value at (${row}, ${col}): ${String(value)}`);
      }
      tiles.push({ id: nextId++, value, row, col });
    }
  }
  const score = sanitizeScore(options.score);
  const bestScore = Math.max(sanitizeScore(options.bestScore), score);
  const won = options.won ?? tiles.some((tile) => tile.value >= WIN_TILE);
  return {
    tiles,
    ghosts: [],
    score,
    bestScore,
    lastGain: 0,
    moveCount: sanitizeScore(options.moveCount),
    won,
    keepPlaying: options.keepPlaying ?? false,
    over: !hasLegalMoves(tiles),
    nextId,
    previous: options.previous ?? null,
  };
}

export function createInitialState(options: InitialStateOptions = {}): GameState {
  const random = options.random ?? Math.random;
  const first = spawnRandomTile([], 1, random);
  const second = spawnRandomTile(first.tiles, first.nextId, random);
  const bestScore = sanitizeScore(options.bestScore);
  return {
    tiles: second.tiles,
    ghosts: [],
    score: 0,
    bestScore,
    lastGain: 0,
    moveCount: 0,
    won: false,
    keepPlaying: false,
    over: !hasLegalMoves(second.tiles),
    nextId: second.nextId,
    previous: null,
  };
}

export function move(
  state: GameState,
  direction: Direction,
  random: RandomFn = Math.random,
): GameState {
  if (state.over || (state.won && !state.keepPlaying)) return state;

  const lookup = new Map<string, Tile>();
  for (const tile of state.tiles) {
    lookup.set(`${tile.row},${tile.col}`, tile);
  }

  const nextTiles: Tile[] = [];
  const ghosts: GhostTile[] = [];
  let nextId = state.nextId;
  let gain = 0;
  let changed = false;

  for (let lineIndex = 0; lineIndex < BOARD_SIZE; lineIndex++) {
    const coords = getLineCoords(direction, lineIndex);
    const active: Tile[] = [];
    for (const coord of coords) {
      const tile = lookup.get(`${coord.row},${coord.col}`);
      if (tile) active.push(tile);
    }

    let targetIndex = 0;
    for (let i = 0; i < active.length;) {
      const target = coords[targetIndex];
      const current = active[i];
      const next = active[i + 1];

      if (next && current.value === next.value) {
        const mergedValue = current.value * 2;
        changed = true;
        gain += mergedValue;
        ghosts.push(
          { id: current.id, value: current.value, row: target.row, col: target.col },
          { id: next.id, value: next.value, row: target.row, col: target.col },
        );
        nextTiles.push({
          id: nextId++,
          value: mergedValue,
          row: target.row,
          col: target.col,
          merged: true,
        });
        i += 2;
      } else {
        if (current.row !== target.row || current.col !== target.col) {
          changed = true;
        }
        nextTiles.push({
          id: current.id,
          value: current.value,
          row: target.row,
          col: target.col,
        });
        i += 1;
      }
      targetIndex += 1;
    }
  }

  if (!changed) return state;

  const previous: GameSnapshot = {
    tiles: settleTiles(state.tiles),
    score: state.score,
    won: state.won,
    keepPlaying: state.keepPlaying,
    over: state.over,
    moveCount: state.moveCount,
    nextId: state.nextId,
  };

  const spawned = spawnRandomTile(nextTiles, nextId, random);
  const score = state.score + gain;
  const bestScore = Math.max(state.bestScore, score);
  const won = state.won || spawned.tiles.some((tile) => tile.value >= WIN_TILE);
  const over = !hasLegalMoves(spawned.tiles);

  return {
    tiles: spawned.tiles,
    ghosts,
    score,
    bestScore,
    lastGain: gain,
    moveCount: state.moveCount + 1,
    won,
    keepPlaying: state.keepPlaying,
    over,
    nextId: spawned.nextId,
    previous,
  };
}

export function continueAfterWin(state: GameState): GameState {
  if (!state.won || state.keepPlaying) return state;
  return {
    ...state,
    keepPlaying: true,
    ghosts: [],
  };
}

export function undo(state: GameState): GameState {
  const prev = state.previous;
  if (!prev) return state;
  return {
    tiles: settleTiles(prev.tiles),
    ghosts: [],
    score: prev.score,
    bestScore: state.bestScore,
    lastGain: 0,
    moveCount: prev.moveCount,
    won: prev.won,
    keepPlaying: prev.keepPlaying,
    over: prev.over,
    nextId: prev.nextId,
    previous: null,
  };
}

export function restart(state: GameState, random: RandomFn = Math.random): GameState {
  return createInitialState({ bestScore: state.bestScore, random });
}

export function clearGhosts(state: GameState): GameState {
  if (state.ghosts.length === 0) return state;
  return { ...state, ghosts: [] };
}

export function canUndo(state: GameState): boolean {
  return state.previous !== null;
}

export function shouldConfirmRestart(state: GameState): boolean {
  return !state.over && (state.score > 0 || state.moveCount > 0);
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function getDefaultLocks(): LockManagerLike | null {
  try {
    if (typeof navigator === "undefined") return null;
    const locks = navigator.locks;
    return locks && typeof locks.request === "function" ? locks : null;
  } catch {
    return null;
  }
}

function parseBestScore(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return 0;
  const parsed = Number(raw.trim());
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function readBestScore(storage: StorageLike | null = getDefaultStorage()): number {
  if (!storage) return 0;
  try {
    return parseBestScore(storage.getItem(BEST_SCORE_KEY));
  } catch {
    return 0;
  }
}

export async function writeBestScore(
  score: number,
  storage: StorageLike | null = getDefaultStorage(),
  locks: LockManagerLike | null = getDefaultLocks(),
): Promise<BestScoreWriteResult> {
  const safe = sanitizeScore(score);
  if (!storage) return { saved: false, bestScore: safe };

  const writeOnce = (): BestScoreWriteResult => {
    let observed = safe;
    try {
      const existing = parseBestScore(storage.getItem(BEST_SCORE_KEY));
      observed = Math.max(existing, safe);
      if (existing > safe || existing === safe) {
        return { saved: true, bestScore: existing };
      }
      storage.setItem(BEST_SCORE_KEY, String(observed));
      return { saved: true, bestScore: observed };
    } catch {
      return { saved: false, bestScore: observed };
    }
  };

  if (locks && typeof locks.request === "function") {
    try {
      // Serialize read-compare-write across same-origin tabs when Web Locks is available.
      return await locks.request(BEST_SCORE_LOCK_NAME, { mode: "exclusive" }, async () =>
        writeOnce(),
      );
    } catch {
      // Fall back below if the lock manager fails.
    }
  }

  // Fallback without Web Locks is best-effort only and is not atomic across concurrent tabs.
  return writeOnce();
}
