import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  Gamepad2,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { games, type GameId, type Player, type Stats } from "./catalog";
import { FarmPanel } from "./farm/FarmPanel";
import "./arcade.css";

export function Arcade() {
  const [game, setGame] = useState<GameId | null>(null);
  const [round, setRound] = useState(0);
  const [audio, setAudio] = useState(false);
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm motion-safe:animate-in motion-safe:fade-in" />
      <Dialog.Content className="arcade" data-playing={!!game}>
        {game && <Dialog.Title className="sr-only">{games[game].name}</Dialog.Title>}
        <Dialog.Description className="sr-only">
          {game ? games[game].controls : "Choose a game to play without leaving your workspace."}
        </Dialog.Description>
        {game ? (
          <Game
            key={game + round}
            id={game}
            audio={audio}
            toggleAudio={() => setAudio(!audio)}
            back={() => setGame(null)}
            restart={() => setRound(round + 1)}
          />
        ) : (
          <div className="arcade-library">
            <div className="arcade-label">
              <Gamepad2 size={19} /> DSA Studio
            </div>
            <Dialog.Title>Mini games</Dialog.Title>
            <div className="arcade-cards">
              {(Object.keys(games) as GameId[]).map((id) => {
                const item = games[id];
                return (
                  <button
                    key={id}
                    className="arcade-card"
                    onClick={() => setGame(id)}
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

interface GameProps {
  id: GameId;
  audio: boolean;
  toggleAudio: () => void;
  back: () => void;
  restart: () => void;
}

type GameStatus = "loading" | "ready" | "load-error" | "webgl-unavailable" | "context-lost";

function Game({ id, audio, toggleAudio, back, restart }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<GameStatus>("loading");
  const [stats, update] = useState<Stats>({ score: 0 });
  const config = games[id];

  useEffect(() => {
    let cancelled = false;
    function fail(reason: "load-error" | "webgl-unavailable" | "context-lost") {
      if (cancelled) return;
      if (reason === "context-lost") {
        player.current?.dispose();
        player.current = null;
      }
      setStatus(reason);
    }
    Promise.all([import("./engine"), id === "farm" ? import("./farm/farm") : null])
      .then(([{ start, scenes }, planet]) => {
        if (cancelled || !canvas.current) return;
        let failed = false;
        const created = start(
          canvas.current,
          id === "farm" ? planet!.farm : scenes[id],
          update,
          (reason) => {
            failed = true;
            fail(reason);
          },
        );
        if (failed) {
          created.dispose();
          return;
        }
        player.current = created;
        setStatus("ready");
        canvas.current.focus({ preventScroll: true });
      })
      .catch(() => fail("load-error"));
    function autoPause() {
      if (document.hidden) setPaused(true);
    }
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
        {id !== "farm" && status !== "webgl-unavailable" && (
          <button className="arcade-icon" aria-label="Restart" title="Restart" onClick={restart}>
            <RotateCcw />
          </button>
        )}
        <button
          className="arcade-icon"
          aria-label={paused ? "Resume game" : "Pause game"}
          title={paused ? "Resume" : "Pause"}
          disabled={!ready}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play /> : <Pause />}
        </button>
      </div>
      <div className="arcade-stage" data-farm={id === "farm"}>
        <canvas ref={canvas} tabIndex={0} aria-label={config.name + " — " + config.controls} />
        {ready && !paused && stats.farm && (
          <FarmPanel
            info={stats.farm}
            coins={stats.score}
            action={(command) => player.current?.action(command)}
          />
        )}
        {ready && !paused && !stats.farm && (
          <div className="arcade-score">
            {config.unit} <b>{stats.score}</b>
            {stats.lives !== undefined && (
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
            {status === "load-error" ? (
              <>
                <strong>Couldn’t load the game</strong>
                <span>
                  Check your connection and try again.
                  {id === "farm" && stats.farm?.saved === true
                    ? " Your Pocket Earth save is safe."
                    : id === "farm" && stats.farm?.saved === false
                      ? " Browser storage is unavailable, so recent progress wasn’t saved."
                      : ""}
                </span>
                <div className="flex flex-wrap justify-center gap-2">
                  <button onClick={restart}>Try again</button>
                  <button onClick={back}>All games</button>
                </div>
              </>
            ) : status === "webgl-unavailable" ? (
              <>
                <strong>WebGL 2 isn’t available</strong>
                <span>
                  Your browser or device can’t run 3D games right now.
                  {id === "farm" && stats.farm?.saved === true
                    ? " Your Pocket Earth save is safe on this device."
                    : id === "farm" && stats.farm?.saved === false
                      ? " Browser storage is unavailable, so progress cannot be saved on this device."
                      : ""}
                </span>
                <div className="flex flex-wrap justify-center gap-2">
                  <button onClick={back}>All games</button>
                  <Dialog.Close>Back to workspace</Dialog.Close>
                </div>
              </>
            ) : status === "context-lost" ? (
              <>
                <strong>Graphics context was lost</strong>
                <span>
                  Your browser reset the 3D display.
                  {id === "farm" && stats.farm?.saved === true
                    ? " Your crops, coins, city upgrades, and ferry timers are saved."
                    : id === "farm" && stats.farm?.saved === false
                      ? " Browser storage is unavailable, so recent changes may not have been saved."
                      : ""}
                </span>
                <div className="flex flex-wrap justify-center gap-2">
                  <button onClick={restart}>Restore display</button>
                  <button onClick={back}>All games</button>
                </div>
              </>
            ) : status === "loading" ? (
              "Loading game…"
            ) : stats.over ? (
              <>
                <strong>{id === "rush" ? "Run complete" : "Tower complete"}</strong>
                <span>
                  {config.unit} · {stats.score}
                </span>
                <button onClick={restart}>Play again</button>
              </>
            ) : (
              <>
                <strong>Paused</strong>
                {id === "farm" && <span>Ferries and crops keep going.</span>}
                <button onClick={() => setPaused(false)}>Resume</button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="arcade-controls">{config.controls}</div>
    </>
  );
}
