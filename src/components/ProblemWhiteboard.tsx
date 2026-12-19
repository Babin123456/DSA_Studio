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

const COLORS = [
  { label: "Blue", value: "#1d4ed8" },
  { label: "Red", value: "#dc2626" },
  { label: "Green", value: "#15803d" },
  { label: "Graphite", value: "#111827" },
] as const;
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

function WhiteboardEditor({
  problemId,
  onCloseBlocked,
}: {
  problemId: string;
  onCloseBlocked: (blocked: boolean) => void;
}) {
  const saved = useProgressEntry(problemId).whiteboard;
  const { ready, owner } = useProgressAccess();
  const { setWhiteboard } = useProgressActions();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const pointerRef = useRef<number | null>(null);
  const savingRef = useRef(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "failed">("idle");
  const [confirmClear, setConfirmClear] = useState(false);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>(() => parseWhiteboard(saved) ?? []);
  const [color, setColor] = useState<string>(COLORS[0].value);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [status, setStatus] = useState("");
  const [loadError, setLoadError] = useState(() =>
    parseWhiteboard(saved) === null
      ? "This saved whiteboard could not be read. Clear it to start a new board."
      : "",
  );
  const lastSavedRef = useRef(saved);
  const locked = !ready || saveState === "saving";
  const drawingDisabled = locked || Boolean(loadError);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = () => {
      const active = activeStrokeRef.current;
      redraw(canvas, active ? [...strokes, active] : strokes);
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [strokes]);

  useEffect(() => {
    if (saved === lastSavedRef.current || saveState !== "idle") return;

    lastSavedRef.current = saved;
    const next = parseWhiteboard(saved);
    if (next === null) {
      setLoadError("This saved whiteboard could not be read. Clear it to start a new board.");
      return;
    }
    setLoadError("");
    setStrokes(next);
  }, [saved, saveState]);

  async function persist(next: WhiteboardStroke[]) {
    if (savingRef.current) return;
    const serialized = next.length === 0 ? "" : serializeWhiteboard(next);
    if (serialized === null) {
      setStatus("The board is full. Undo a stroke or clear the board before drawing more.");
      if (canvasRef.current) redraw(canvasRef.current, strokes);
      return;
    }

    setLoadError("");
    setStrokes(next);
    savingRef.current = true;
    onCloseBlocked(true);
    setSaveState("saving");
    setStatus("Saving drawing?");

    let accepted = false;
    try {
      accepted = await setWhiteboard(problemId, serialized);
    } catch {
      // Keep the unsaved drawing available for retry.
    }
    savingRef.current = false;
    if (!accepted) {
      setSaveState("failed");
      setStatus("The drawing could not be saved. Retry before closing, or discard your changes.");
      return;
    }

    setSaveState("idle");
    onCloseBlocked(false);
    setStatus(
      owner === "guest"
        ? "Saved on this device."
        : "Saved on this device. Changes sync when online.",
    );
  }

  function discardDraft() {
    const original = parseWhiteboard(saved);
    lastSavedRef.current = saved;
    setStrokes(original ?? []);
    setLoadError(
      original === null
        ? "This saved whiteboard could not be read. Clear it to start a new board."
        : "",
    );
    setStatus("");
    setSaveState("idle");
    onCloseBlocked(false);
  }

  function beginStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (
      drawingDisabled ||
      savingRef.current ||
      activeStrokeRef.current ||
      event.isPrimary === false ||
      event.button !== 0
    )
      return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerRef.current = event.pointerId;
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
    if (!active || pointerRef.current !== event.pointerId || active.points.length >= 1_000) return;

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

  function finishStroke(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = activeStrokeRef.current;
    if (!stroke || event.pointerId !== pointerRef.current) return;
    continueStroke(event);
    activeStrokeRef.current = null;
    pointerRef.current = null;
    void persist([...strokes, stroke]);
  }

  function cancelStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!activeStrokeRef.current || event.pointerId !== pointerRef.current) return;
    activeStrokeRef.current = null;
    pointerRef.current = null;
    redraw(event.currentTarget, strokes);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Pen color">
          {COLORS.map(({ label, value }) => (
            <button
              key={value}
              type="button"
              aria-label={label + " pen"}
              aria-pressed={color === value && tool === "pen"}
              disabled={drawingDisabled}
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
          disabled={drawingDisabled}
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
          disabled={drawingDisabled || strokes.length === 0}
          onClick={() => void persist(strokes.slice(0, -1))}
        >
          <Undo2 aria-hidden="true" />
          Undo
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={locked || (strokes.length === 0 && !loadError)}
          onClick={() => setConfirmClear(true)}
        >
          Clear
        </Button>
      </div>

      {confirmClear && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Clear this drawing?</span>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={locked}
            onClick={() => {
              setConfirmClear(false);
              void persist([]);
            }}
          >
            Clear drawing
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setConfirmClear(false)}>
            Keep drawing
          </Button>
        </div>
      )}

      <canvas
        ref={canvasRef}
        aria-label={`Whiteboard for ${problemId}`}
        className="h-[min(55dvh,28rem)] w-full touch-none rounded-lg border border-slate-300 bg-white"
        onPointerDown={beginStroke}
        onPointerMove={continueStroke}
        onPointerUp={finishStroke}
        onPointerCancel={cancelStroke}
        onLostPointerCapture={cancelStroke}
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
      {saveState === "failed" && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={!ready} onClick={() => void persist(strokes)}>
            Retry save
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={discardDraft}>
            Discard unsaved changes
          </Button>
        </div>
      )}
    </div>
  );
}

type ProblemWhiteboardProps = { problemId: string; problemTitle: string };

export function ProblemWhiteboard(props: ProblemWhiteboardProps) {
  const { owner } = useProgressAccess();
  return <WhiteboardDialog key={owner} {...props} />;
}

function WhiteboardDialog({ problemId, problemTitle }: ProblemWhiteboardProps) {
  const saved = useProgressEntry(problemId).whiteboard;
  const { ready } = useProgressAccess();
  const [open, setOpen] = useState(false);
  const [closeBlocked, setCloseBlocked] = useState(false);
  const active = Boolean(saved && saved !== "[]");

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
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next || !closeBlocked) setOpen(next);
        }}
      >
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
          {open && (
            <WhiteboardEditor
              key={problemId}
              problemId={problemId}
              onCloseBlocked={setCloseBlocked}
            />
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={closeBlocked}
              onClick={() => setOpen(false)}
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
