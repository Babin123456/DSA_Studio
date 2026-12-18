import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Eraser, PenLine, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useProgressAccess, useProgressActions, useProgressEntry } from "@/lib/progress-store";
import {
  parseWhiteboard,
  serializeWhiteboard,
  type WhiteboardPoint,
  type WhiteboardStroke,
} from "@/lib/whiteboard";

const COLORS = ["#1d4ed8", "#dc2626", "#15803d", "#111827"] as const;
const INITIAL_STROKE_SIZE = 3;

function getPoint(event: PointerEvent<HTMLCanvasElement>): WhiteboardPoint {
  const rect = event.currentTarget.getBoundingClientRect();
  return [
    Math.max(0, Math.min(10_000, Math.round(((event.clientX - rect.left) / rect.width) * 10_000))),
    Math.max(0, Math.min(10_000, Math.round(((event.clientY - rect.top) / rect.height) * 10_000))),
  ];
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: WhiteboardStroke,
  width: number,
  height: number,
) {
  const [first, ...rest] = stroke.points;
  if (!first) return;

  context.save();
  context.globalCompositeOperation = stroke.tool === "eraser" ? "destination-out" : "source-over";
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = stroke.size;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo((first[0] / 10_000) * width, (first[1] / 10_000) * height);

  if (rest.length === 0) {
    context.arc(
      (first[0] / 10_000) * width,
      (first[1] / 10_000) * height,
      stroke.size / 2,
      0,
      Math.PI * 2,
    );
    context.fill();
  } else {
    for (const point of rest) {
      context.lineTo((point[0] / 10_000) * width, (point[1] / 10_000) * height);
    }
    context.stroke();
  }
  context.restore();
}

function redraw(canvas: HTMLCanvasElement, strokes: WhiteboardStroke[]) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const context = canvas.getContext("2d");
  if (!context) return;

  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, rect.width, rect.height);
  for (const stroke of strokes) drawStroke(context, stroke, rect.width, rect.height);
}

function WhiteboardEditor({ problemId }: { problemId: string }) {
  const saved = useProgressEntry(problemId).whiteboard;
  const { ready } = useProgressAccess();
  const { setWhiteboard } = useProgressActions();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>(() => parseWhiteboard(saved) ?? []);
  const [color, setColor] = useState<string>(COLORS[0]);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [status, setStatus] = useState("");
  const [loadError, setLoadError] = useState(() =>
    parseWhiteboard(saved) === null
      ? "This saved whiteboard could not be read. Clear it to start a new board."
      : "",
  );
  const lastSavedRef = useRef(saved);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = () => redraw(canvas, strokes);
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [strokes]);

  useEffect(() => {
    if (saved === lastSavedRef.current) return;

    lastSavedRef.current = saved;
    const next = parseWhiteboard(saved);
    if (next === null) {
      setLoadError("This saved whiteboard could not be read. Clear it to start a new board.");
      return;
    }
    setLoadError("");
    setStrokes(next);
  }, [saved]);

  function persist(next: WhiteboardStroke[]) {
    const serialized = serializeWhiteboard(next);
    if (serialized === null) {
      setStatus("The board is full. Undo a stroke or clear the board before drawing more.");
      return false;
    }

    lastSavedRef.current = serialized;
    const savedSuccessfully = setWhiteboard(problemId, serialized);
    setStatus(savedSuccessfully ? "Saved to this problem." : "Could not save this whiteboard.");
    return savedSuccessfully;
  }

  function beginStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!ready || loadError) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const stroke: WhiteboardStroke = {
      tool,
      color,
      size: tool === "eraser" ? 16 : INITIAL_STROKE_SIZE,
      points: [getPoint(event)],
    };
    activeStrokeRef.current = stroke;
    const rect = event.currentTarget.getBoundingClientRect();
    const context = event.currentTarget.getContext("2d");
    if (context) drawStroke(context, stroke, rect.width, rect.height);
  }

  function continueStroke(event: PointerEvent<HTMLCanvasElement>) {
    const active = activeStrokeRef.current;
    if (!active || active.points.length >= 1_000) return;

    const point = getPoint(event);
    const previous = active.points[active.points.length - 1];
    if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) < 12) return;

    active.points.push(point);
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const context = canvas.getContext("2d");
    if (context && previous) {
      context.save();
      context.globalCompositeOperation =
        active.tool === "eraser" ? "destination-out" : "source-over";
      context.strokeStyle = active.color;
      context.lineWidth = active.size;
      context.lineCap = "round";
      context.beginPath();
      context.moveTo((previous[0] / 10_000) * rect.width, (previous[1] / 10_000) * rect.height);
      context.lineTo((point[0] / 10_000) * rect.width, (point[1] / 10_000) * rect.height);
      context.stroke();
      context.restore();
    }
  }

  function finishStroke() {
    const stroke = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!stroke) return;

    const next = [...strokes, stroke];
    if (next.length > 100 || !persist(next)) {
      if (next.length > 100) {
        setStatus("The board has reached its stroke limit. Undo a stroke or clear the board.");
      }
      const canvas = canvasRef.current;
      if (canvas) redraw(canvas, strokes);
      return;
    }
    setStrokes(next);
  }

  function clearBoard() {
    setLoadError("");
    if (persist([])) setStrokes([]);
  }

  function undoStroke() {
    const next = strokes.slice(0, -1);
    if (persist(next)) setStrokes(next);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Pen color">
          {COLORS.map((value) => (
            <button
              key={value}
              type="button"
              aria-label={`Use ${value} pen`}
              aria-pressed={color === value && tool === "pen"}
              disabled={!ready || Boolean(loadError)}
              onClick={() => {
                setColor(value);
                setTool("pen");
              }}
              className="size-8 rounded-full border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              style={{ backgroundColor: value }}
            />
          ))}
        </div>
        <Button
          type="button"
          variant={tool === "eraser" ? "secondary" : "outline"}
          size="sm"
          disabled={!ready || Boolean(loadError)}
          aria-pressed={tool === "eraser"}
          onClick={() => setTool(tool === "eraser" ? "pen" : "eraser")}
        >
          <Eraser aria-hidden="true" />
          Eraser
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!ready || strokes.length === 0}
          onClick={undoStroke}
        >
          <Undo2 aria-hidden="true" />
          Undo
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!ready || (strokes.length === 0 && !loadError)}
          onClick={clearBoard}
        >
          Clear
        </Button>
      </div>

      <canvas
        ref={canvasRef}
        aria-label={`Whiteboard for ${problemId}`}
        className="h-[min(55dvh,28rem)] w-full touch-none rounded-lg border border-slate-300 bg-white"
        onPointerDown={beginStroke}
        onPointerMove={continueStroke}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
      {loadError ? (
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
      ) : (
        <p role="status" aria-live="polite" className="text-xs text-muted-foreground">
          {status ||
            (ready ? "Draw to save automatically with this problem." : "Loading saved progress…")}
        </p>
      )}
    </div>
  );
}

export function ProblemWhiteboard({
  problemId,
  problemTitle,
}: {
  problemId: string;
  problemTitle: string;
}) {
  const saved = useProgressEntry(problemId).whiteboard;
  const { ready } = useProgressAccess();
  const [open, setOpen] = useState(false);
  const active = Boolean(saved);

  return (
    <>
      <button
        type="button"
        aria-label={`${active ? "Open saved whiteboard for" : "Open whiteboard for"} ${problemTitle}`}
        aria-haspopup="dialog"
        disabled={!ready}
        onClick={() => setOpen(true)}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        title={active ? "Open saved whiteboard" : "Open whiteboard"}
      >
        <PenLine className={`h-4 w-4 ${active ? "text-primary" : ""}`} aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="[overflow-wrap:anywhere]">
              {problemTitle} whiteboard
            </DialogTitle>
            <DialogDescription>
              Sketch an approach, trace an example, or work through edge cases. Your drawing is
              saved with this problem.
            </DialogDescription>
          </DialogHeader>
          {open && <WhiteboardEditor key={problemId} problemId={problemId} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
