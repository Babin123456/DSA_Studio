import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  Feather,
  Gamepad2,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { gameOrder, games, type Game3DId, type GameId, type Player, type Stats } from "./catalog";
import {
  clearChallengeFromLocation,
  type ArcadeChallenge,
  type ChallengeParseResult,
} from "./challenge";
import { sites } from "./farm/garden";
import { FarmPanel } from "./farm/FarmPanel";
import "./arcade.css";

const loadGame2048 = () => import("./game2048/Game2048");
const loadHeapHarbor = () => import("./heap-harbor/HeapHarbor");

function createLazyGame2048() {
  return lazy(loadGame2048);
}

function createLazyHeapHarbor() {
  return lazy(loadHeapHarbor);
}

interface GameErrorBoundaryProps {
  children: ReactNode;
  title: string;
  onRetry: () => void;
  onBack: () => void;
}

interface GameErrorBoundaryState {
  hasError: boolean;
}

class GameErrorBoundary extends Component<GameErrorBoundaryProps, GameErrorBoundaryState> {
  state: GameErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): GameErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <>
          <div className="arcade-toolbar">
            <button
              className="arcade-icon"
              aria-label="All games"
              title="All games"
              onClick={this.props.onBack}
            >
              <ArrowLeft />
            </button>
            <strong>{this.props.title}</strong>
          </div>
          <div className="arcade-stage">
            <div className="arcade-overlay" role="alert">
              <strong>Couldn’t load the game</strong>
              <span>Check your connection and try again, or reload the page.</span>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ hasError: false });
                    this.props.onRetry();
                  }}
                >
                  Try again
                </button>
                <button type="button" onClick={this.props.onBack}>
                  All games
                </button>
                <button type="button" onClick={() => window.location.reload()}>
                  Reload page
                </button>
              </div>
            </div>
          </div>
        </>
      );
    }
    return this.props.children;
  }
}

export interface ArcadeProps {
  initialChallengeResult?: ChallengeParseResult;
  onClearChallenge?: () => void;
}

export function Arcade({ initialChallengeResult, onClearChallenge }: ArcadeProps = {}) {
  const [game, setGame] = useState<GameId | null>(() =>
    initialChallengeResult?.status === "valid" ? initialChallengeResult.challenge.game : null,
  );
  const [activeChallenge, setActiveChallenge] = useState<ArcadeChallenge | null>(() =>
    initialChallengeResult?.status === "valid" ? initialChallengeResult.challenge : null,
  );
  const [challengeIssue, setChallengeIssue] = useState<string | null>(() =>
    initialChallengeResult?.status === "expired" || initialChallengeResult?.status === "invalid"
      ? initialChallengeResult.reason
      : null,
  );
  const [round, setRound] = useState(0);
  const [audio, setAudio] = useState(false);

  useEffect(() => {
    if (!initialChallengeResult) return;
    if (initialChallengeResult.status === "valid") {
      setGame(initialChallengeResult.challenge.game);
      setActiveChallenge(initialChallengeResult.challenge);
      setChallengeIssue(null);
    } else if (
      initialChallengeResult.status === "expired" ||
      initialChallengeResult.status === "invalid"
    ) {
      setGame(null);
      setActiveChallenge(null);
      setChallengeIssue(initialChallengeResult.reason);
    }
  }, [initialChallengeResult]);

  const dismissChallengeIssue = useCallback(() => {
    setChallengeIssue(null);
    clearChallengeFromLocation();
    onClearChallenge?.();
  }, [onClearChallenge]);

  const exitChallenge = useCallback(() => {
    setActiveChallenge(null);
    clearChallengeFromLocation();
    onClearChallenge?.();
  }, [onClearChallenge]);
  const [game2048Attempt, setGame2048Attempt] = useState(0);
  const [LazyGame2048, setLazyGame2048] = useState(createLazyGame2048);
  const [heapHarborAttempt, setHeapHarborAttempt] = useState(0);
  const [LazyHeapHarbor, setLazyHeapHarbor] = useState(createLazyHeapHarbor);
  const escapeHandlerRef = useRef<((repeat: boolean) => boolean) | null>(null);
  const registerEscape = useCallback((handler: ((repeat: boolean) => boolean) | null) => {
    escapeHandlerRef.current = handler;
  }, []);
  const retryGame2048 = useCallback(() => {
    setLazyGame2048(createLazyGame2048());
    setGame2048Attempt((attempt) => attempt + 1);
  }, []);
  const retryHeapHarbor = useCallback(() => {
    setLazyHeapHarbor(createLazyHeapHarbor());
    setHeapHarborAttempt((attempt) => attempt + 1);
  }, []);
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm motion-safe:animate-in motion-safe:fade-in" />
      <Dialog.Content
        className="arcade"
        data-playing={!!game}
        data-game={game ?? undefined}
        onEscapeKeyDown={(event) => {
          if (escapeHandlerRef.current?.(event.repeat)) event.preventDefault();
        }}
      >
        {game && <Dialog.Title className="sr-only">{games[game].name}</Dialog.Title>}
        <Dialog.Description className="sr-only">
          {game ? games[game].controls : "Choose a game to play without leaving your workspace."}
        </Dialog.Description>
        {game === "2048" ? (
          <GameErrorBoundary
            key={game2048Attempt}
            title="2048"
            onRetry={retryGame2048}
            onBack={() => setGame(null)}
          >
            <Suspense
              fallback={
                <div className="arcade-overlay" role="status">
                  Loading game…
                </div>
              }
            >
              <LazyGame2048
                audio={audio}
                toggleAudio={() => setAudio((enabled) => !enabled)}
                back={() => setGame(null)}
                registerEscape={registerEscape}
              />
            </Suspense>
          </GameErrorBoundary>
        ) : game === "heap-harbor" ? (
          <GameErrorBoundary
            key={heapHarborAttempt}
            title="Heap Harbor"
            onRetry={retryHeapHarbor}
            onBack={() => {
              setGame(null);
              exitChallenge();
            }}
          >
            <Suspense
              fallback={
                <div className="arcade-overlay" role="status">
                  Loading game…
                </div>
              }
            >
              <LazyHeapHarbor
                audio={audio}
                toggleAudio={() => setAudio((enabled) => !enabled)}
                back={() => {
                  setGame(null);
                  exitChallenge();
                }}
                initialChallenge={activeChallenge}
                onExitChallenge={exitChallenge}
              />
            </Suspense>
          </GameErrorBoundary>
        ) : game ? (
          <Game
            key={game + round}
            id={game}
            audio={audio}
            toggleAudio={() => setAudio((enabled) => !enabled)}
            back={() => setGame(null)}
            restart={() => setRound(round + 1)}
          />
        ) : (
          <div className="arcade-library">
            <div className="arcade-label">
              <Gamepad2 size={19} /> DSA Studio
            </div>
            <Dialog.Title>Mini games</Dialog.Title>
            {challengeIssue && (
              <div
                role="alert"
                data-testid="arcade-challenge-recovery"
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
              >
                <span>{challengeIssue}</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="rounded-md bg-primary px-2.5 py-1 font-semibold text-primary-foreground"
                    onClick={() => {
                      dismissChallengeIssue();
                      setActiveChallenge(null);
                      setGame("heap-harbor");
                    }}
                  >
                    Open Heap Harbor
                  </button>
                  <button
                    type="button"
                    className="rounded-md border border-border bg-background px-2.5 py-1 font-medium"
                    onClick={dismissChallengeIssue}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            <div className="arcade-cards">
              {gameOrder.map((id) => {
                const item = games[id];
                return (
                  <button
                    key={id}
                    className="arcade-card"
                    onClick={() => {
                      if (challengeIssue) dismissChallengeIssue();
                      setGame(id);
                    }}
                    style={{ "--accent-game": item.color } as React.CSSProperties}
                  >
                    <img src={"/arcade/" + id + ".webp"} alt="" />
                    <span className="arcade-info">
                      <span className="arcade-label">{item.mood}</span>
                      <strong>{item.name}</strong>
                      <span>{item.summary}</span>
                    </span>
                    <span className="arcade-play">
                      <Play size={15} fill="currentColor" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <Dialog.Close
          className="arcade-icon arcade-close"
          aria-label="Close mini games"
          title="Close mini games"
        >
          <X />
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

const volumeKey = "dsa-studio:bloom-volume";

function readVolume() {
  try {
    const stored = localStorage.getItem(volumeKey);
    const value = Number(stored);
    if (stored?.trim() && Number.isInteger(value) && value >= 0 && value <= 100) return value;
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return 100;
}

function BloomControls({ player, audio }: { player: Player; audio: boolean }) {
  const [motion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"));
  const [calm, setCalm] = useState(motion.matches);
  const [volume, setVolume] = useState(readVolume);

  useEffect(() => {
    const sync = () => setCalm(motion.matches);
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, [motion]);
  useEffect(() => player.setCalm?.(calm), [player, calm]);
  useEffect(() => player.setVolume(volume / 100), [player, volume]);

  return (
    <div className="bloom-controls">
      <button aria-pressed={calm} onClick={() => setCalm(!calm)}>
        <Feather size={15} aria-hidden="true" /> Calm mode
      </button>
      <label>
        Volume
        <input
          type="range"
          min="0"
          max="100"
          value={volume}
          aria-valuetext={volume + "%" + (audio ? "" : " (game muted)")}
          onChange={(event) => {
            setVolume(event.target.valueAsNumber);
            try {
              localStorage.setItem(volumeKey, event.target.value);
            } catch {
              // Keep the in-memory setting for this round.
            }
          }}
        />
        <span aria-hidden="true">{volume}%</span>
      </label>
    </div>
  );
}

interface RushControlsProps {
  practice: boolean;
  onSelectPractice: (enabled: boolean) => void;
  onRestartPractice: () => void;
}

function RushControls({ practice, onSelectPractice, onRestartPractice }: RushControlsProps) {
  return (
    <div className="rush-controls" role="region" aria-label="Neon Rush mode and cues">
      <div className="rush-mode-group">
        <button type="button" aria-pressed={!practice} onClick={() => onSelectPractice(false)}>
          Scored run
        </button>
        <button type="button" aria-pressed={practice} onClick={() => onSelectPractice(true)}>
          Practice (untimed)
        </button>
        {practice && (
          <button type="button" onClick={onRestartPractice}>
            Restart practice
          </button>
        )}
      </div>
      <div className="rush-cues" aria-label="Shape and color legend">
        <span className="rush-cue rush-cue-barrier">
          <span aria-hidden="true">✕</span> Barrier: dodge
        </span>
        <span className="rush-cue rush-cue-crystal">
          <span aria-hidden="true">◆</span> Crystal: {practice ? "practice (no score)" : "+5 pts"}
        </span>
      </div>
    </div>
  );
}

interface GameProps {
  id: Game3DId;
  audio: boolean;
  toggleAudio: () => void;
  back: () => void;
  restart: () => void;
}

function Game({ id, audio, toggleAudio, back, restart }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const reducedMotion = useReducedMotion();
  const summaryId = useId();
  const [paused, setPaused] = useState(reducedMotion);
  const startButton = useRef<HTMLButtonElement>(null);
  const [started, setStarted] = useState(!reducedMotion);
  const resume = () => {
    setStarted(true);
    setPaused(false);
  };
  useEffect(() => {
    if (reducedMotion) setPaused(true);
  }, [reducedMotion]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [stats, update] = useState<Stats>({ score: 0 });
  const [rushPractice, setRushPractice] = useState(false);
  const config = games[id];
  const [expiredPop, setExpiredPop] = useState(0);

  // The score overlay unmounts on pause, but the last pop should still expire.
  useEffect(() => {
    if (id !== "bloom" || stats.score === 0) return;
    const timer = window.setTimeout(() => setExpiredPop(stats.score), 650);
    return () => window.clearTimeout(timer);
  }, [id, stats.score]);

  useEffect(() => {
    let cancelled = false;
    function fail() {
      if (!cancelled) setStatus("error");
    }
    Promise.all([import("./engine"), id === "farm" ? import("./farm/farm") : null])
      .then(([{ start, scenes }, planet]) => {
        if (cancelled || !canvas.current) return;
        player.current = start(
          canvas.current,
          id === "farm" ? planet!.farm : scenes[id],
          update,
          fail,
        );
        setStatus("ready");
      })
      .catch(fail);
    function autoPause() {
      if (document.hidden) setPaused(true);
    }
    if (document.hidden) setPaused(true);
    document.addEventListener("visibilitychange", autoPause);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", autoPause);
      player.current?.dispose();
      player.current = null;
    };
  }, [id]);

  useEffect(() => {
    player.current?.pause(paused || !!stats.over || status !== "ready");
    if (paused && status === "ready") startButton.current?.focus({ preventScroll: true });
    if (!paused && !stats.over && status === "ready")
      canvas.current?.focus({ preventScroll: true });
  }, [paused, stats.over, status]);
  useEffect(() => {
    player.current?.sound(audio);
  }, [audio, status]);

  const ready = status === "ready" && !stats.over;
  return (
    <>
      <div className="arcade-toolbar">
        <button className="arcade-icon" aria-label="All games" title="All games" onClick={back}>
          <ArrowLeft />
        </button>
        <strong>{config.name}</strong>
        <button
          className="arcade-icon"
          aria-label="Game sound"
          aria-pressed={audio}
          title={audio ? "Mute" : "Enable sound"}
          onClick={() => {
            toggleAudio();
            if (ready && !paused) canvas.current?.focus({ preventScroll: true });
          }}
        >
          {audio ? <Volume2 /> : <VolumeX />}
        </button>
        {id !== "farm" && (
          <button className="arcade-icon" aria-label="Restart" title="Restart" onClick={restart}>
            <RotateCcw />
          </button>
        )}
        <button
          className="arcade-icon"
          aria-label={paused ? "Resume game" : "Pause game"}
          title={paused ? "Resume" : "Pause"}
          disabled={!ready || !started}
          onClick={paused ? resume : () => setPaused(true)}
        >
          {paused ? <Play /> : <Pause />}
        </button>
      </div>
      {id === "bloom" && status === "ready" && player.current && (
        <BloomControls player={player.current} audio={audio} />
      )}
      {id === "rush" && status === "ready" && player.current && (
        <RushControls
          practice={rushPractice}
          onSelectPractice={(nextPractice) => {
            setRushPractice(nextPractice);
            setPaused(false);
            player.current?.setPractice?.(nextPractice);
            canvas.current?.focus({ preventScroll: true });
          }}
          onRestartPractice={() => {
            setRushPractice(true);
            setPaused(false);
            player.current?.setPractice?.(true);
            canvas.current?.focus({ preventScroll: true });
          }}
        />
      )}
      <div className="arcade-stage" data-farm={id === "farm"}>
        <canvas
          ref={canvas}
          tabIndex={ready && !paused ? 0 : -1}
          aria-label={config.name + " — " + config.controls}
          aria-describedby={summaryId}
        />
        <p id={summaryId} className="sr-only" aria-live="polite" aria-atomic="true">
          {ready && !paused && (
            <>
              {id === "rush" && stats.practice
                ? `${config.name}. Untimed practice. ${stats.practiceClears ?? 0} cleared.`
                : `${config.name}. ${stats.score} ${config.unit.toLowerCase()}.`}
              {!stats.practice && stats.lives !== undefined && " Lives remaining: " + stats.lives + "."}
              {stats.perfect && " Perfect!"}
              {stats.farm && (
                <>
                  {" "}
                  {sites[stats.farm.index]?.name}. {stats.farm.ready} ready to harvest.
                </>
              )}
            </>
          )}
        </p>
        {ready && !paused && stats.farm && (
          <FarmPanel
            info={stats.farm}
            coins={stats.score}
            action={(command) => player.current?.action(command)}
          />
        )}
        {ready && !paused && !stats.farm && (
          <div className="arcade-score">
            {id === "rush" && stats.practice ? (
              <>
                <span className="rush-practice-pill">Practice · Untimed</span>
                <span>
                  Cleared <b>{stats.practiceClears ?? 0}</b>
                </span>
              </>
            ) : (
              <>
                {config.unit} <b>{stats.score}</b>
              </>
            )}
            {id === "bloom" && stats.score > expiredPop && (
              <span key={stats.score} className="bloom-pop" aria-hidden="true">
                +1
              </span>
            )}
            {!stats.practice && stats.lives !== undefined && (
              <span aria-label={stats.lives + " lives"} className="flex gap-1 text-pink-300">
                {[1, 2, 3].map((n) => (
                  <Heart key={n} size={15} fill={stats.lives! >= n ? "currentColor" : "none"} />
                ))}
              </span>
            )}
            {stats.perfect && (
              <span className="text-amber-200" key={stats.score}>
                Perfect!
              </span>
            )}
          </div>
        )}
        {(!ready || paused) && (
          <div className="arcade-overlay" role="status">
            {status === "error" ? (
              <>
                <strong>Couldn’t load the game</strong>
                <span>Check your connection and enable WebGL 2 in your browser.</span>
                <button onClick={restart}>Try again</button>
              </>
            ) : status === "loading" ? (
              "Loading game…"
            ) : stats.over ? (
              <>
                <strong>{id === "rush" ? "Run complete" : "Tower complete"}</strong>
                <span>
                  {config.unit} · {stats.score}
                </span>
                <div className="flex flex-wrap justify-center gap-2">
                  <button onClick={restart}>Play again</button>
                  {id === "rush" && (
                    <button
                      type="button"
                      onClick={() => {
                        setRushPractice(true);
                        setPaused(false);
                        player.current?.setPractice?.(true);
                        canvas.current?.focus({ preventScroll: true });
                      }}
                    >
                      Practice mode
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <strong>{started ? "Paused" : "Ready to play"}</strong>
                {id === "farm" && <span>Ferries and crops keep going.</span>}
                <button ref={startButton} onClick={resume}>
                  {started ? "Resume" : "Start game"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="arcade-controls">{config.controls}</div>
    </>
  );
}
