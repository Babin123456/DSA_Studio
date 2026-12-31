import type { ReactNode } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useStepPlayer } from "@/hooks/use-step-player";

export function ImmersivePlayback({
  player,
  total,
  speed,
  onSpeedChange,
  children,
}: {
  player: ReturnType<typeof useStepPlayer>;
  total: number;
  speed: number;
  onSpeedChange: (speed: number) => void;
  children?: ReactNode;
}) {
  const playLabel = player.playing
    ? "Pause execution"
    : player.atEnd
      ? "Replay execution"
      : "Play execution";
  const PlayIcon = player.playing ? Pause : player.atEnd ? RotateCcw : Play;
  return (
    <div className="lesson-immersive-dock" role="group" aria-label="Fullscreen playback">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Previous step"
        title="Previous step"
        onClick={player.prev}
        disabled={player.atStart}
      >
        <SkipBack aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={playLabel}
        title={player.reducedMotion ? "Reduced motion: use Previous or Next" : playLabel}
        onClick={player.toggle}
        disabled={player.reducedMotion || total < 2}
      >
        <PlayIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Next step"
        title="Next step"
        onClick={player.next}
        disabled={player.atEnd}
      >
        <SkipForward aria-hidden="true" />
      </Button>
      <details className="lesson-immersive-options">
        <summary aria-label="Timeline and speed" title="Timeline and speed">
          <SlidersHorizontal aria-hidden="true" />
        </summary>
        <div className="lesson-immersive-popover">
          <div className="flex justify-between gap-2">
            <span>Step timeline</span>
            <span aria-hidden="true" className="tabular-nums">
              {player.index + 1} / {total}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, total - 1)}
            value={player.index}
            onChange={(event) => player.seek(event.currentTarget.valueAsNumber)}
            disabled={total < 2}
            aria-label="Step timeline"
            aria-valuetext={"Step " + (player.index + 1) + " of " + total}
            className="w-full accent-primary"
          />
          <label className="flex flex-wrap items-center gap-2">
            Speed
            <input
              type="range"
              min={0.5}
              max={3}
              step={0.5}
              disabled={player.reducedMotion}
              value={speed}
              onChange={(event) => onSpeedChange(event.currentTarget.valueAsNumber)}
              className="min-w-16 flex-1 accent-primary"
            />
            <span className="tabular-nums">{speed}×</span>
          </label>
        </div>
      </details>
      {children}
    </div>
  );
}
