import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, RotateCcw, Trophy, Undo2, Volume2, VolumeX } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  BOARD_SIZE,
  canUndo,
  clearGhosts,
  continueAfterWin,
  createInitialState,
  move as applyMove,
  readBestScore,
  restart as restartGame,
  shouldConfirmRestart,
  undo as undoMove,
  writeBestScore,
  type Direction,
  type GameState,
  type RandomFn,
  type Tile,
} from "./engine";
import { createGame2048Sound } from "./sound";
import { useGame2048Input } from "./useGame2048Input";
import "./game2048.css";

const GHOST_DURATION_MS = 165;
const EMPTY_CELLS = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, index) => index);

export interface Game2048Props {
  audio: boolean;
  toggleAudio: () => void;
  back: () => void;
  registerEscape?: (handler: ((repeat: boolean) => boolean) | null) => void;
  initialState?: GameState;
  random?: RandomFn;
}

interface RenderTile extends Tile {
  readonly ghost?: boolean;
}

function getTileTier(value: number): string {
  return value >= 4096 ? "max" : String(value);
}

function getDigitBucket(value: number): string {
  const digits = String(value).length;
  if (digits <= 2) return "short";
  if (digits === 3) return "medium";
  if (digits === 4) return "long";
  return "xlong";
}

function tilePositionStyle(row: number, col: number): CSSProperties {
  return { "--row": row, "--col": col } as CSSProperties;
}

const BoardBackground = memo(function BoardBackground() {
  return (
    <div className="game2048-grid" aria-hidden="true">
      {EMPTY_CELLS.map((index) => (
        <div key={index} className="game2048-cell" />
      ))}
    </div>
  );
});

const TileView = memo(function TileView({ tile }: { tile: RenderTile }) {
  return (
    <div
      className="game2048-tile"
      style={tilePositionStyle(tile.row, tile.col)}
      data-ghost={tile.ghost || undefined}
      data-tile-id={tile.ghost ? undefined : tile.id}
      data-value={tile.ghost ? undefined : tile.value}
      data-row={tile.ghost ? undefined : tile.row}
      data-col={tile.ghost ? undefined : tile.col}
      aria-hidden={tile.ghost || undefined}
    >
      {!tile.ghost && (
        <span className="sr-only">
          {`Row ${tile.row + 1}, column ${tile.col + 1}: ${tile.value}`}
        </span>
      )}
      <div
        className="game2048-tile-inner"
        data-tier={getTileTier(tile.value)}
        data-digits={getDigitBucket(tile.value)}
        data-new={!tile.ghost && tile.isNew ? true : undefined}
        data-merged={!tile.ghost && tile.merged ? true : undefined}
        aria-hidden="true"
      >
        {tile.value}
      </div>
    </div>
  );
});

export function Game2048({
  audio,
  toggleAudio,
  back,
  registerEscape,
  initialState,
  random,
}: Game2048Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const primaryOverlayBtnRef = useRef<HTMLButtonElement>(null);
  const ghostTimerRef = useRef<number | null>(null);
  const soundRef = useRef<ReturnType<typeof createGame2048Sound> | null>(null);
  const suppressEscapeRepeatRef = useRef(false);

  const [session, setSession] = useState<{ state: GameState; baselineBest: number }>(() => {
    const start =
      initialState ??
      createInitialState({ bestScore: readBestScore(), random: random ?? Math.random });
    return { state: start, baselineBest: start.bestScore };
  });
  const { state, baselineBest } = session;
  const [confirmingRestart, setConfirmingRestart] = useState(false);
  const [storageSaved, setStorageSaved] = useState(true);
  const [announcement, setAnnouncement] = useState("");
  const lastPersistedRef = useRef<number>(state.bestScore);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const showingWin = state.won && !state.keepPlaying;
  const showingGameOver = state.over && !showingWin;
  const blocked = showingWin || showingGameOver;
  const undoAvailable = canUndo(state);
  const isNewBest =
    state.bestScore > baselineBest && state.bestScore === state.score && state.score > 0;

  const updateGameState = useCallback((next: GameState, resetBaseline = false) => {
    stateRef.current = next;
    setSession((prev) => {
      const bestScore = Math.max(next.bestScore, prev.state.bestScore);
      const nextState = bestScore === next.bestScore ? next : { ...next, bestScore };
      return {
        state: nextState,
        baselineBest: resetBaseline ? bestScore : prev.baselineBest,
      };
    });
  }, []);

  const scheduleGhostClear = useCallback(() => {
    if (ghostTimerRef.current !== null) {
      window.clearTimeout(ghostTimerRef.current);
    }
    ghostTimerRef.current = window.setTimeout(() => {
      ghostTimerRef.current = null;
      setSession((prev) => {
        const cleared = clearGhosts(prev.state);
        if (cleared === prev.state) return prev;
        return { ...prev, state: cleared };
      });
    }, GHOST_DURATION_MS);
  }, []);

  const clearGhostTimer = useCallback(() => {
    if (ghostTimerRef.current !== null) {
      window.clearTimeout(ghostTimerRef.current);
      ghostTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const sound = createGame2048Sound();
    soundRef.current = sound;
    return () => {
      clearGhostTimer();
      sound.dispose();
      soundRef.current = null;
    };
  }, [clearGhostTimer]);

  useEffect(() => {
    soundRef.current?.setEnabled(audio);
  }, [audio]);

  useEffect(() => {
    if (state.bestScore <= lastPersistedRef.current || state.bestScore <= 0) return;
    let cancelled = false;

    void writeBestScore(state.bestScore).then((result) => {
      if (cancelled) return;
      if (result.saved) {
        lastPersistedRef.current = Math.max(lastPersistedRef.current, result.bestScore);
      }
      setStorageSaved(result.saved);

      setSession((prev) => {
        if (result.bestScore <= prev.state.bestScore) return prev;
        return {
          state: { ...prev.state, bestScore: result.bestScore },
          // Another tab already holds this higher score, so advance baselineBest too.
          baselineBest: Math.max(prev.baselineBest, result.bestScore),
        };
      });
    });

    return () => {
      cancelled = true;
    };
  }, [state.bestScore, state.moveCount]);

  useEffect(() => {
    boardRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (showingWin || showingGameOver) {
      primaryOverlayBtnRef.current?.focus({ preventScroll: true });
    }
  }, [showingWin, showingGameOver]);

  const focusBoard = useCallback(() => {
    boardRef.current?.focus({ preventScroll: true });
  }, []);

  const handleMove = useCallback(
    (direction: Direction) => {
      const current = stateRef.current;
      const next = applyMove(current, direction, random ?? Math.random);
      if (next === current) return;

      updateGameState(next);
      if (next.ghosts.length > 0) {
        scheduleGhostClear();
      } else {
        clearGhostTimer();
      }

      if (next.won && !current.won) {
        soundRef.current?.win();
        setAnnouncement(`You reached 2048! Score ${next.score}.`);
      } else if (next.over) {
        soundRef.current?.over();
        setAnnouncement(`Game over. Final score ${next.score}.`);
      } else if (next.lastGain > 0) {
        let highestMerged = 2;
        for (const tile of next.tiles) {
          if (tile.merged && tile.value > highestMerged) highestMerged = tile.value;
        }
        soundRef.current?.merge(highestMerged);
        setAnnouncement(`Moved ${direction}, gained ${next.lastGain}, score ${next.score}.`);
      } else {
        soundRef.current?.move();
        setAnnouncement(`Moved ${direction}.`);
      }
    },
    [clearGhostTimer, random, scheduleGhostClear, updateGameState],
  );

  const handleUndo = useCallback(() => {
    const current = stateRef.current;
    if (!canUndo(current)) return;
    clearGhostTimer();
    const restored = undoMove(current);
    updateGameState(restored);
    setConfirmingRestart(false);
    setAnnouncement(`Move undone. Score ${restored.score}.`);
    focusBoard();
  }, [clearGhostTimer, focusBoard, updateGameState]);

  const startFreshGame = useCallback(() => {
    clearGhostTimer();
    const fresh = restartGame(stateRef.current, random ?? Math.random);
    updateGameState(fresh, true);
    setConfirmingRestart(false);
    setAnnouncement("New game started.");
    focusBoard();
  }, [clearGhostTimer, focusBoard, random, updateGameState]);

  const requestRestart = useCallback(() => {
    if (shouldConfirmRestart(stateRef.current)) {
      setConfirmingRestart(true);
      return;
    }
    startFreshGame();
  }, [startFreshGame]);

  const cancelRestart = useCallback(() => {
    setConfirmingRestart(false);
    focusBoard();
  }, [focusBoard]);

  const confirmingRef = useRef(confirmingRestart);
  useEffect(() => {
    confirmingRef.current = confirmingRestart;
  }, [confirmingRestart]);

  useEffect(() => {
    function handleEscapeKeyUp(event: KeyboardEvent) {
      if (event.key === "Escape") suppressEscapeRepeatRef.current = false;
    }
    window.addEventListener("keyup", handleEscapeKeyUp, true);
    return () => {
      suppressEscapeRepeatRef.current = false;
      window.removeEventListener("keyup", handleEscapeKeyUp, true);
    };
  }, []);

  useEffect(() => {
    if (!registerEscape) return;
    registerEscape((repeat) => {
      if (confirmingRef.current) {
        suppressEscapeRepeatRef.current = true;
        cancelRestart();
        return true;
      }
      return repeat && suppressEscapeRepeatRef.current;
    });
    return () => registerEscape(null);
  }, [cancelRestart, registerEscape]);

  const handleContinue = useCallback(() => {
    const next = continueAfterWin(stateRef.current);
    if (next === stateRef.current) return;
    updateGameState(next);
    setAnnouncement("Continuing beyond 2048.");
    focusBoard();
  }, [focusBoard, updateGameState]);

  useGame2048Input({
    rootRef,
    boardRef,
    blocked,
    confirmingRestart,
    onMove: handleMove,
    onCancelRestart: cancelRestart,
  });

  // Single keyed list with one component type keeps DOM identity across active -> ghost merges.
  const renderTiles = useMemo<RenderTile[]>(() => {
    const combined: RenderTile[] = state.tiles.slice();
    for (const ghost of state.ghosts) {
      combined.push({ ...ghost, ghost: true });
    }
    combined.sort((a, b) => a.id - b.id);
    return combined;
  }, [state.ghosts, state.tiles]);

  return (
    <div ref={rootRef} className="game2048">
      <div className="arcade-toolbar game2048-toolbar">
        <button className="arcade-icon" aria-label="All games" title="All games" onClick={back}>
          <ArrowLeft />
        </button>
        <strong>2048</strong>
        <button
          className="arcade-icon"
          aria-label="Game sound"
          aria-pressed={audio}
          title={audio ? "Mute" : "Enable sound"}
          onClick={() => {
            toggleAudio();
            if (!blocked && !confirmingRestart) focusBoard();
          }}
        >
          {audio ? <Volume2 /> : <VolumeX />}
        </button>
      </div>

      <div className="game2048-body">
        <header className="game2048-header">
          <div className="game2048-summary">
            <p className="game2048-tagline">
              {state.won ? "Keep merging past 2048" : "Merge tiles to reach 2048"}
            </p>
            <div className="game2048-actions">
              <button
                type="button"
                className="game2048-btn"
                onClick={handleUndo}
                disabled={!undoAvailable || confirmingRestart}
                aria-label="Undo"
                title="Undo last move"
              >
                <Undo2 size={16} aria-hidden="true" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                className="game2048-btn game2048-btn-primary"
                onClick={requestRestart}
                disabled={confirmingRestart}
                aria-label="New game"
                title="Start a new game"
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>New game</span>
              </button>
            </div>
          </div>

          <div className="game2048-scores" aria-label="Game scores">
            <div className="game2048-score-card">
              <span className="game2048-score-label">Score</span>
              <strong className="game2048-score-value" data-testid="score-value">
                {state.score}
              </strong>
              {state.lastGain > 0 && (
                <span key={state.moveCount} className="game2048-score-delta" aria-hidden="true">
                  +{state.lastGain}
                </span>
              )}
            </div>
            <div className="game2048-score-card" data-best={isNewBest || undefined}>
              <span className="game2048-score-label">Best</span>
              <strong className="game2048-score-value" data-testid="best-score-value">
                {state.bestScore}
              </strong>
            </div>
          </div>
        </header>

        <div className="game2048-board-wrap">
          <div
            ref={boardRef}
            className="game2048-board"
            role="group"
            tabIndex={0}
            aria-label="2048 board"
            data-testid="game2048-board"
          >
            <BoardBackground />
            <div className="game2048-tiles" aria-live="off">
              {renderTiles.map((tile) => (
                <TileView key={tile.id} tile={tile} />
              ))}
            </div>

            {(showingWin || showingGameOver) && (
              <div
                className="game2048-overlay"
                role="status"
                aria-labelledby="game2048-overlay-title"
                data-variant={showingWin ? "win" : "over"}
              >
                {showingWin ? (
                  <>
                    <span className="game2048-trophy" aria-hidden="true">
                      <Trophy size={28} />
                    </span>
                    <strong id="game2048-overlay-title">You reached 2048!</strong>
                    <p>Score · {state.score}</p>
                    <div className="game2048-overlay-actions">
                      <button
                        ref={primaryOverlayBtnRef}
                        type="button"
                        className="game2048-btn game2048-btn-primary"
                        onClick={handleContinue}
                      >
                        Keep playing
                      </button>
                      <button type="button" className="game2048-btn" onClick={startFreshGame}>
                        New game
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <strong id="game2048-overlay-title">Game over</strong>
                    <p>
                      Final score · {state.score}
                      {isNewBest ? " · New best" : ""}
                    </p>
                    <div className="game2048-overlay-actions">
                      <button
                        ref={primaryOverlayBtnRef}
                        type="button"
                        className="game2048-btn game2048-btn-primary"
                        onClick={startFreshGame}
                      >
                        Play again
                      </button>
                      {undoAvailable && (
                        <button type="button" className="game2048-btn" onClick={handleUndo}>
                          Undo last move
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <AlertDialog
          open={confirmingRestart}
          onOpenChange={(open) => {
            if (!open && confirmingRef.current) cancelRestart();
          }}
        >
          <AlertDialogPrimitive.Portal>
            <AlertDialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-slate-950/55 backdrop-blur-xs" />
            <AlertDialogPrimitive.Content
              className="fixed left-1/2 top-1/2 z-[61] grid w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground shadow-2xl focus:outline-none"
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                cancelBtnRef.current?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                focusBoard();
              }}
              onEscapeKeyDown={(event) => {
                event.preventDefault();
                suppressEscapeRepeatRef.current = true;
                cancelRestart();
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle>Start a new game?</AlertDialogTitle>
                <AlertDialogDescription>
                  {state.score > 0
                    ? `Your current score of ${state.score} will be lost.`
                    : "Your current board progress will be lost."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel ref={cancelBtnRef} onClick={cancelRestart}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction onClick={startFreshGame}>Confirm new game</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogPrimitive.Content>
          </AlertDialogPrimitive.Portal>
        </AlertDialog>

        <footer className="arcade-controls game2048-footer">
          <span>Arrow keys, WASD, or swipe to merge tiles</span>
          {!storageSaved && (
            <span className="game2048-storage-note">
              Storage unavailable · Best score lasts for this session
            </span>
          )}
        </footer>

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
      </div>
    </div>
  );
}

export default Game2048;
