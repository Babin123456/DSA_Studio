import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";

export function VisualizationControls({
  index,
  total,
  playing,
  reducedMotion = false,
  speed,
  atStart,
  atEnd,
  onToggle,
  onNext,
  onPrev,
  onReset,
  onSeek,
  onSpeedChange,
}: {
  index: number;
  total: number;
  playing: boolean;
  reducedMotion?: boolean;
  speed: number;
  atStart: boolean;
  atEnd: boolean;
  onToggle: () => void;
  onNext: () => void;
  onPrev: () => void;
  onReset: () => void;
  onSeek: (step: number) => void;
  onSpeedChange: (speed: number) => void;
}) {
  return (
    <div className="lesson-playback-controls space-y-3 rounded-lg border border-border/70 bg-card/95 p-3 backdrop-blur-sm">
      {reducedMotion && (
        <p className="text-xs">Reduced motion is on. Use Previous, Next, or the timeline.</p>
      )}
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={Math.max(1, total - 1)}
          value={index}
          className="min-w-0 flex-1 accent-primary"
          onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
          disabled={total < 2}
          aria-label="Step timeline"
          aria-valuetext={`Step ${index + 1} of ${total}`}
        />
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
          {index + 1} / {total}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            size="sm"
            onClick={onToggle}
            disabled={reducedMotion || total < 2}
            aria-label={playing ? "Pause execution" : atEnd ? "Replay execution" : "Play execution"}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            {playing ? "Pause" : atEnd ? "Replay" : "Play"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onPrev}
            disabled={atStart}
            aria-label="Previous step"
          >
            <SkipBack aria-hidden="true" />
            Prev
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onNext}
            disabled={atEnd}
            aria-label="Next step"
          >
            Next
            <SkipForward aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onReset}
            disabled={atStart && !playing}
            aria-label="Reset visualization"
            title="Reset visualization"
            className="px-2 sm:px-3"
          >
            <RotateCcw aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </Button>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Speed
          <input
            type="range"
            disabled={reducedMotion}
            value={speed}
            min={0.5}
            max={3}
            step={0.5}
            onChange={(event) => onSpeedChange(event.currentTarget.valueAsNumber)}
            className="w-20 accent-primary"
            aria-valuetext={`${speed} times normal speed`}
          />
          <span className="w-8 shrink-0 font-medium tabular-nums">{speed}×</span>
        </label>
      </div>
    </div>
  );
}
