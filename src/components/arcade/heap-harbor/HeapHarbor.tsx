import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Anchor,
  ArrowLeft,
  Check,
  Copy,
  Flag,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { buildChallengeUrl, type ArcadeChallenge } from "../challenge";
import {
  ROUNDS,
  confirmFocus,
  createGame,
  dispatchRoot,
  heapPriorities,
  isMinHeap,
  leftIndex,
  loadSavedHarborState,
  moveFocus,
  nextRound,
  parentIndex,
  placeWaiting,
  rightIndex,
  saveHarborState,
  selectBerth,
  startRound,
  type Boat,
  type FocusDir,
  type HarborState,
} from "./engine";
import { createHeapHarborSound } from "./sound";
import "./heap-harbor.css";

export interface HeapHarborProps {
  audio: boolean;
  toggleAudio: () => void;
  back: () => void;
  initialChallenge?: ArcadeChallenge | null;
  onExitChallenge?: () => void;
}

function heapLevels(count: number): number[][] {
  const levels: number[][] = [];
  for (let index = 0; index < count; index++) {
    const level = Math.floor(Math.log2(index + 1));
    levels[level] ??= [];
    levels[level].push(index);
  }
  return levels;
}

function BoatChip({
  boat,
  index,
  selected,
  focused,
  related,
  broken,
  compact,
  onSelect,
}: {
  boat: Boat;
  index: number;
  selected: boolean;
  focused: boolean;
  related: boolean;
  broken: boolean;
  compact?: boolean;
  onSelect: (index: number) => void;
}) {
  return (
    <button
      type="button"
      className={compact ? "heap-harbor-boat heap-harbor-boat-compact" : "heap-harbor-boat"}
      data-index={index}
      data-priority={boat.priority}
      data-selected={selected || undefined}
      data-focused={focused || undefined}
      data-related={related || undefined}
      data-broken={broken || undefined}
      aria-pressed={selected}
      aria-label={`Berth ${index}, ${boat.name}, priority ${boat.priority}, cargo ${boat.cargo}`}
      onClick={() => onSelect(index)}
    >
      <span className="heap-harbor-pennant">{boat.priority}</span>
      <span className="heap-harbor-hull">
        <strong>{boat.name}</strong>
        <em>{compact ? `berth ${index}` : boat.cargo}</em>
      </span>
      {!compact && <span className="heap-harbor-berth">#{index}</span>}
    </button>
  );
}

export function HeapHarbor({
  audio,
  toggleAudio,
  back,
  initialChallenge = null,
  onExitChallenge,
}: HeapHarborProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const shareInputRef = useRef<HTMLInputElement>(null);
  const soundRef = useRef<ReturnType<typeof createHeapHarborSound> | null>(null);
  const [sharedChallenge, setSharedChallenge] = useState<ArcadeChallenge | null>(initialChallenge);
  const [state, setState] = useState<HarborState>(() =>
    initialChallenge
      ? startRound(initialChallenge.roundIndex)
      : (loadSavedHarborState() ?? createGame()),
  );
  const stateRef = useRef(state);
  const [shareStatus, setShareStatus] = useState<string>("");
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const round = ROUNDS[state.roundIndex];
  const heapOk = isMinHeap(state.heap);
  const priorities = heapPriorities(state.heap);
  const levels = heapLevels(state.heap.length);

  useEffect(() => {
    setSharedChallenge(initialChallenge);
    if (initialChallenge) {
      const next = startRound(initialChallenge.roundIndex);
      stateRef.current = next;
      setState(next);
    }
  }, [initialChallenge]);

  useEffect(() => {
    stateRef.current = state;
    if (!sharedChallenge) {
      saveHarborState(state);
    }
  }, [state, sharedChallenge]);

  useEffect(() => {
    const sound = createHeapHarborSound();
    soundRef.current = sound;
    return () => sound.dispose();
  }, []);

  useEffect(() => {
    soundRef.current?.setEnabled(audio);
  }, [audio]);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, [state.roundIndex]);

  const apply = useCallback((next: HarborState, previous: HarborState) => {
    stateRef.current = next;
    setState(next);
    rootRef.current?.focus({ preventScroll: true });
    if (next.tone === "warn" && next.illegalMoves > previous.illegalMoves) soundRef.current?.warn();
    else if (next.legalSwaps > previous.legalSwaps) soundRef.current?.swap();
    else if (next.dispatched.length > previous.dispatched.length) soundRef.current?.sail();
    else if (next.heap.length > previous.heap.length) soundRef.current?.dock();
    if (next.phase === "complete" && previous.phase !== "complete") soundRef.current?.complete();
  }, []);

  const onSelect = useCallback(
    (index: number) => {
      apply(selectBerth(stateRef.current, index), stateRef.current);
    },
    [apply],
  );

  const shareCurrentRound = useCallback(async () => {
    const baseHref = typeof window === "undefined" ? "https://dsa.studio/" : window.location.origin;
    const shareUrl = buildChallengeUrl(baseHref, {
      game: "heap-harbor",
      roundId: round.id,
    });
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(shareUrl);
      setFallbackUrl(null);
      setShareStatus("Challenge link copied. Guests opening it start a separate round.");
    } catch {
      setFallbackUrl(shareUrl);
      setShareStatus("Clipboard access is unavailable. Copy the challenge link below.");
    }
  }, [round.id]);

  const leaveSharedChallenge = useCallback(() => {
    setSharedChallenge(null);
    const saved = loadSavedHarborState() ?? createGame();
    stateRef.current = saved;
    setState(saved);
    onExitChallenge?.();
  }, [onExitChallenge]);

  const related = useMemo(() => {
    const set = new Set<number>();
    const index = state.selected ?? state.focus;
    if (state.heap.length === 0) return set;
    if (index > 0) set.add(parentIndex(index));
    const left = leftIndex(index);
    const right = rightIndex(index);
    if (left < state.heap.length) set.add(left);
    if (right < state.heap.length) set.add(right);
    return set;
  }, [state.focus, state.heap.length, state.selected]);

  const brokenChild = useMemo(() => {
    const set = new Set<number>();
    for (let i = 1; i < state.heap.length; i++) {
      if (state.heap[parentIndex(i)].priority > state.heap[i].priority) {
        set.add(i);
        set.add(parentIndex(i));
      }
    }
    return set;
  }, [state.heap]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const harborRoot = root;

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      if (target && target !== document.body && !harborRoot.contains(target)) {
        return;
      }
      const current = stateRef.current;
      const key = event.key;
      if (target?.closest("[role='tab']")) {
        return;
      }
      const focusedControl =
        target?.closest("button") &&
        !target.closest(".heap-harbor-boat") &&
        !target.closest(".heap-harbor-open-berth");
      if (focusedControl && (key === " " || key === "Enter" || key === "p" || key === "P")) {
        return;
      }
      const dir: Record<string, FocusDir> = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
        w: "up",
        W: "up",
        s: "down",
        S: "down",
        a: "left",
        A: "left",
        d: "right",
        D: "right",
      };

      if (key === " " || key === "Enter") {
        event.preventDefault();
        const boat = target?.closest<HTMLElement>(".heap-harbor-boat");
        const berth = boat?.dataset.index;
        if (berth !== undefined) {
          apply(selectBerth(current, Number(berth)), current);
        } else {
          apply(confirmFocus(current), current);
        }
        return;
      }
      if (key === "p" || key === "P") {
        event.preventDefault();
        apply(placeWaiting(current), current);
        return;
      }
      if (key === "x" || key === "X" || key === "Backspace") {
        event.preventDefault();
        apply(dispatchRoot(current), current);
        return;
      }
      if (dir[key]) {
        event.preventDefault();
        const boat = target?.closest<HTMLElement>(".heap-harbor-boat");
        const berth = boat?.dataset.index;
        const origin =
          berth !== undefined && Number.isInteger(Number(berth))
            ? { ...current, focus: Number(berth) }
            : current;
        apply(moveFocus(origin, dir[key]), current);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [apply]);

  const nextBerth = state.heap.length;

  return (
    <div
      ref={rootRef}
      className="heap-harbor"
      data-testid="heap-harbor"
      data-phase={state.phase}
      data-heap={priorities.join(",")}
      tabIndex={0}
      role="application"
      aria-label="Heap Harbor"
    >
      <div className="arcade-toolbar heap-harbor-toolbar">
        <button className="arcade-icon" aria-label="All games" title="All games" onClick={back}>
          <ArrowLeft />
        </button>
        <strong>Heap Harbor</strong>
        <button
          className="arcade-icon"
          aria-label="Game sound"
          aria-pressed={audio}
          title={audio ? "Mute" : "Enable sound"}
          onClick={toggleAudio}
        >
          {audio ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          className="arcade-icon"
          aria-label="Share challenge"
          title="Copy replayable challenge link"
          data-testid="heap-harbor-share"
          onClick={() => void shareCurrentRound()}
        >
          <Share2 />
        </button>
        <button
          className="arcade-icon"
          aria-label="Restart round"
          title="Restart round"
          onClick={() => apply(startRound(state.roundIndex), state)}
        >
          <RotateCcw />
        </button>
      </div>

      <div className="heap-harbor-body">
        {sharedChallenge && (
          <aside className="heap-harbor-shared" data-testid="heap-harbor-shared-banner">
            <div>
              <strong>Shared challenge · {round.title}</strong>
              <span>Playing in a separate round so your local saved progress stays safe.</span>
            </div>
            <button
              type="button"
              className="heap-harbor-shared-exit"
              onClick={leaveSharedChallenge}
            >
              Play your own round
            </button>
          </aside>
        )}

        {shareStatus && (
          <p
            className="heap-harbor-share-status"
            role="status"
            data-testid="heap-harbor-share-status"
          >
            <Check size={14} aria-hidden="true" />
            <span>{shareStatus}</span>
          </p>
        )}

        {fallbackUrl && (
          <div className="heap-harbor-share-fallback" data-testid="heap-harbor-share-fallback">
            <label htmlFor="heap-harbor-share-url">Copy replayable challenge link</label>
            <div className="heap-harbor-share-row">
              <input
                id="heap-harbor-share-url"
                ref={shareInputRef}
                type="text"
                readOnly
                aria-label="Challenge link"
                value={fallbackUrl}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button
                type="button"
                className="heap-harbor-action"
                onClick={() => {
                  shareInputRef.current?.focus();
                  shareInputRef.current?.select();
                }}
              >
                <Copy size={14} aria-hidden="true" />
                Select link
              </button>
              <button
                type="button"
                className="arcade-icon"
                aria-label="Dismiss share link"
                onClick={() => {
                  setFallbackUrl(null);
                  setShareStatus("");
                }}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}
        <header className="heap-harbor-header">
          <div>
            <p className="heap-harbor-kicker">{round.mood}</p>
            <h2>{round.title}</h2>
            <p className="heap-harbor-summary">{round.summary}</p>
          </div>
          <div
            className="heap-harbor-rounds"
            role="tablist"
            aria-label="Harbor rounds"
            onKeyDown={(event) => {
              const tabs = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='tab']"),
              );
              const currentIndex = tabs.findIndex((tab) => tab === event.target);
              if (currentIndex < 0) return;
              let nextIndex = currentIndex;
              if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                nextIndex = (currentIndex + 1) % tabs.length;
              } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
              } else if (event.key === "Home") {
                nextIndex = 0;
              } else if (event.key === "End") {
                nextIndex = tabs.length - 1;
              } else {
                return;
              }
              event.preventDefault();
              tabs[nextIndex]?.focus();
            }}
          >
            {ROUNDS.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={index === state.roundIndex}
                tabIndex={index === state.roundIndex ? 0 : -1}
                className="heap-harbor-round"
                onClick={() => apply(startRound(index), state)}
              >
                {item.tutorial ? "Practice" : `Round ${index}`}
              </button>
            ))}
          </div>
        </header>

        <div
          className="heap-harbor-status"
          data-ok={heapOk || undefined}
          data-testid="heap-harbor-status"
        >
          <Anchor size={16} aria-hidden="true" />
          <span>
            {heapOk
              ? "Lighthouse clear. The harbor is in order."
              : "Lighthouse hold. Put the boats back in order."}
          </span>
          <span className="heap-harbor-count">
            {state.heap.length} moored · {state.dispatched.length} sailed
          </span>
        </div>

        <p
          className="heap-harbor-message"
          data-tone={state.tone}
          data-testid="heap-harbor-message"
          role="status"
        >
          {state.message}
        </p>

        {round.tutorial && (
          <aside className="heap-harbor-coach" data-testid="heap-harbor-coach">
            <strong>How the two views match</strong>
            <span>
              The top of the tree is berth 0 in the list. A boat in berth i has children in berths
              2i+1 and 2i+2. Pick a boat in either view and the same hull lights up in the other.
            </span>
          </aside>
        )}

        {state.waiting && (
          <div className="heap-harbor-quay" data-testid="heap-harbor-quay">
            <div>
              <span className="heap-harbor-kicker">Waiting at the quay</span>
              <strong>
                {state.waiting.name} · priority {state.waiting.priority}
              </strong>
              <span>{state.waiting.cargo} cargo</span>
            </div>
            <button
              type="button"
              className="heap-harbor-action"
              data-testid="heap-harbor-place-action"
              onClick={() => apply(placeWaiting(stateRef.current), stateRef.current)}
            >
              Place arrival
            </button>
          </div>
        )}

        <div className="heap-harbor-actions">
          <button
            type="button"
            className="heap-harbor-action heap-harbor-action-primary"
            data-testid="heap-harbor-dispatch"
            onClick={() => apply(dispatchRoot(stateRef.current), stateRef.current)}
            disabled={state.phase !== "dispatch"}
          >
            <Flag size={16} aria-hidden="true" />
            Dispatch root
          </button>
          {state.phase === "complete" && (
            <button
              type="button"
              className="heap-harbor-action heap-harbor-action-primary"
              onClick={() => apply(nextRound(stateRef.current), stateRef.current)}
            >
              {state.roundIndex === ROUNDS.length - 1 ? "Replay practice" : "Next round"}
            </button>
          )}
        </div>

        {state.dispatched.length > 0 && (
          <p className="heap-harbor-log" data-testid="heap-harbor-log">
            Left the harbor:{" "}
            {state.dispatched.map((item) => `${item.name} (${item.priority})`).join(" → ")}
          </p>
        )}

        <div className="heap-harbor-stage">
          <section
            className="heap-harbor-tree"
            aria-label="Heap tree view"
            data-testid="heap-harbor-tree"
          >
            <div className="heap-harbor-panel-label">Tree view</div>
            {state.heap.length === 0 ? (
              <p className="heap-harbor-empty">
                {state.waiting
                  ? `The channel is empty. ${state.waiting.name} will become the root in berth 0.`
                  : "The channel is empty."}
              </p>
            ) : (
              <div className="heap-harbor-tree-levels">
                {levels.map((row, level) => (
                  <div key={level} className="heap-harbor-tree-row" data-level={level}>
                    {row.map((index) => (
                      <div key={state.heap[index].id} className="heap-harbor-tree-slot">
                        {index > 0 && (
                          <span className="heap-harbor-tree-link">
                            child of #{parentIndex(index)}
                          </span>
                        )}
                        <BoatChip
                          boat={state.heap[index]}
                          index={index}
                          selected={state.selected === index}
                          focused={state.focus === index}
                          related={related.has(index)}
                          broken={brokenChild.has(index)}
                          compact
                          onSelect={onSelect}
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section
            className="heap-harbor-array"
            aria-label="Heap array view"
            data-testid="heap-harbor-array"
          >
            <div className="heap-harbor-panel-label">Berth list · same boats, left to right</div>
            <ol className="heap-harbor-berths">
              {state.heap.map((item, index) => (
                <li key={item.id}>
                  <BoatChip
                    boat={item}
                    index={index}
                    selected={state.selected === index}
                    focused={state.focus === index}
                    related={related.has(index)}
                    broken={brokenChild.has(index)}
                    onSelect={onSelect}
                  />
                  <span className="heap-harbor-index-note">
                    {index === 0 ? "root" : `parent ${parentIndex(index)}`}
                  </span>
                </li>
              ))}
              {state.waiting && (
                <li>
                  <button
                    type="button"
                    className="heap-harbor-open-berth"
                    data-testid="heap-harbor-open-berth"
                    onClick={() => apply(placeWaiting(stateRef.current), stateRef.current)}
                  >
                    Dock {state.waiting.name} · {state.waiting.priority} in berth {nextBerth}
                  </button>
                </li>
              )}
            </ol>
            <p className="heap-harbor-formula" data-testid="heap-harbor-formula">
              Berths [{priorities.join(", ") || "empty"}]
              {state.heap.length > 1
                ? state.focus === 0
                  ? " · berth 0 is the root"
                  : ` · berth ${state.focus} sits under berth ${parentIndex(state.focus)}`
                : " · berth 0 is the top of the tree"}
            </p>
          </section>
        </div>
      </div>

      <footer className="arcade-controls heap-harbor-footer">
        Tap or click a boat, then the one above or below it. Enter places or swaps. X sends the root
        boat out. Arrow keys move.
      </footer>
      <div className="sr-only" aria-live="polite">
        {state.message}
      </div>
    </div>
  );
}

export default HeapHarbor;
