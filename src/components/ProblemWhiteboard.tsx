import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Eraser, Maximize, Minimize, PenLine, Redo2, Undo2 } from "lucide-react";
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
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import {
  parseWhiteboard,
  serializeWhiteboard,
  type WhiteboardPoint,
  type WhiteboardStroke,
} from "@/lib/whiteboard";

const COLORS = [
  { label: "Blue", value: "#1d4ed8", onDark: "#93c5fd" },
  { label: "Red", value: "#dc2626", onDark: "#fca5a5" },
  { label: "Green", value: "#15803d", onDark: "#86efac" },
  { label: "Graphite", value: "#111827", onDark: "#e2e8f0" },
] as const;
const INITIAL_STROKE_SIZE = 3;
const MAX_HISTORY_STATES = 100;
const EMPTY_HISTORY: DrawingHistory = { undo: [], redo: [] };

type DrawingHistory = { undo: WhiteboardStroke[][]; redo: WhiteboardStroke[][] };

const noCloudSnapshot = () => null;
const subscribeToNoCloud = () => () => {};

function boardInk(value: string, isDark: boolean) {
  return isDark
    ? (COLORS.find((color) => color.value === value.toLowerCase())?.onDark ?? value)
    : value;
}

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
  isDark: boolean,
) {
  const [first, ...rest] = stroke.points;
  if (!first) return;

  context.save();
  context.globalCompositeOperation = stroke.tool === "eraser" ? "destination-out" : "source-over";
  const ink = boardInk(stroke.color, isDark);
  context.strokeStyle = ink;
  context.fillStyle = ink;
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

function redraw(canvas: HTMLCanvasElement, strokes: WhiteboardStroke[], isDark: boolean) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const context = canvas.getContext("2d");
  if (!context) return;

  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, rect.width, rect.height);
  for (const stroke of strokes) drawStroke(context, stroke, rect.width, rect.height, isDark);
}

function WhiteboardEditor({
  problemId,
  problemTitle,
  onCloseBlocked,
  onClose,
}: {
  problemId: string;
  problemTitle: string;
  onCloseBlocked: (blocked: boolean) => void;
  onClose: () => void;
}) {
  const saved = useProgressEntry(problemId).whiteboard;
  const { ready, owner, repository } = useProgressAccess();
  const { mode } = useTheme();
  const isDark = mode === "dark";
  const cloudState = useSyncExternalStore(
    repository?.subscribe ?? subscribeToNoCloud,
    repository?.getSnapshot ?? noCloudSnapshot,
    noCloudSnapshot,
  );
  const { setWhiteboard } = useProgressActions();
  const dialogRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nativeFullscreen = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const pointerRef = useRef<number | null>(null);
  const savingRef = useRef(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "failed">("idle");
  const [confirmClear, setConfirmClear] = useState(false);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>(() => parseWhiteboard(saved) ?? []);
  const [history, setHistory] = useState<DrawingHistory>(EMPTY_HISTORY);
  const [color, setColor] = useState<string>(COLORS[0].value);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [status, setStatus] = useState("");
  const [queuedDrawing, setQueuedDrawing] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(() =>
    parseWhiteboard(saved) === null
      ? "This saved whiteboard could not be read. Clear it to start a new board."
      : "",
  );
  const lastSavedRef = useRef(saved);
  const lastEditRef = useRef<string | null>(null);
  const locked = !ready || saveState === "saving";
  const drawingDisabled = locked || Boolean(loadError);
  const synced = cloudState?.status === "idle" && cloudState.pending === 0;
  const syncMessage =
    queuedDrawing === null || !cloudState
      ? ""
      : !synced
        ? "Saved on this device. Waiting to sync to your account."
        : (cloudState.progress[problemId]?.whiteboard ?? "") === queuedDrawing
          ? "Saved to your account."
          : "Drawing updated from your account.";

  useEffect(() => {
    const onFullscreenChange = () => {
      if (dialogRef.current && document.fullscreenElement === dialogRef.current) {
        nativeFullscreen.current = true;
      } else if (nativeFullscreen.current) {
        nativeFullscreen.current = false;
        setFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = () => {
      const active = activeStrokeRef.current;
      redraw(canvas, active ? [...strokes, active] : strokes, isDark);
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [strokes, isDark]);

  useEffect(() => {
    if (saved === lastSavedRef.current || saveState !== "idle") return;

    lastSavedRef.current = saved;
    if (saved === lastEditRef.current) {
      lastEditRef.current = null;
      return;
    }
    setHistory(EMPTY_HISTORY);
    const next = parseWhiteboard(saved);
    if (next === null) {
      setLoadError("This saved whiteboard could not be read. Clear it to start a new board.");
      return;
    }
    setLoadError("");
    setStrokes(next);
  }, [saved, saveState]);

  async function persist(next: WhiteboardStroke[], nextHistory?: DrawingHistory) {
    if (savingRef.current) return;
    const serialized = next.length === 0 ? "" : serializeWhiteboard(next);
    setQueuedDrawing(null);
    if (serialized === null) {
      setStatus("The board is full. Undo a stroke or clear the board before drawing more.");
      if (canvasRef.current) redraw(canvasRef.current, strokes, isDark);
      return;
    }

    setLoadError("");
    setStrokes(next);
    if (nextHistory) setHistory(nextHistory);
    lastEditRef.current = serialized;
    savingRef.current = true;
    onCloseBlocked(true);
    setSaveState("saving");
    setStatus("Saving drawing…");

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
    if (owner === "guest") {
      setStatus("Saved on this device.");
    } else {
      setStatus("");
      setQueuedDrawing(serialized);
    }
  }

  function discardDraft() {
    const original = parseWhiteboard(saved);
    lastSavedRef.current = saved;
    lastEditRef.current = null;
    setStrokes(original ?? []);
    setHistory(EMPTY_HISTORY);
    setLoadError(
      original === null
        ? "This saved whiteboard could not be read. Clear it to start a new board."
        : "",
    );
    setStatus("");
    setQueuedDrawing(null);
    setSaveState("idle");
    onCloseBlocked(false);
  }

  function editDrawing(next: WhiteboardStroke[]) {
    void persist(next, { undo: [...history.undo, strokes].slice(-MAX_HISTORY_STATES), redo: [] });
  }

  function undoDrawing() {
    if (drawingDisabled || activeStrokeRef.current) return;
    const previous = history.undo.at(-1) ?? (strokes.length ? strokes.slice(0, -1) : null);
    if (!previous) return;
    void persist(previous, { undo: history.undo.slice(0, -1), redo: [...history.redo, strokes] });
  }

  function redoDrawing() {
    if (drawingDisabled || activeStrokeRef.current) return;
    const next = history.redo.at(-1);
    if (next)
      void persist(next, { undo: [...history.undo, strokes], redo: history.redo.slice(0, -1) });
  }

  function handleShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    if (key === "y" || event.shiftKey) redoDrawing();
    else undoDrawing();
  }

  function toggleFullscreen() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    setFullscreen(!fullscreen);
    if (fullscreen && document.fullscreenElement === dialog) {
      void document.exitFullscreen().catch(() => setFullscreen(true));
    } else if (!fullscreen && document.fullscreenEnabled && dialog.requestFullscreen) {
      // The viewport-filling dialog remains available if native fullscreen is unsupported.
      void dialog.requestFullscreen().catch(() => {});
    }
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
    if (context) drawStroke(context, stroke, rect.width, rect.height, isDark);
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
      context.strokeStyle = boardInk(active.color, isDark);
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
    editDrawing([...strokes, stroke]);
  }

  function cancelStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!activeStrokeRef.current || event.pointerId !== pointerRef.current) return;
    activeStrokeRef.current = null;
    pointerRef.current = null;
    redraw(event.currentTarget, strokes, isDark);
  }

  return (
    <DialogContent
      ref={dialogRef}
      className={cn(
        "bg-surface text-foreground",
        fullscreen
          ? "left-0 top-0 flex h-dvh w-dvw max-w-none translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-0"
          : "max-w-4xl",
      )}
      onKeyDown={handleShortcut}
      onEscapeKeyDown={(event) => {
        if (!fullscreen) return;
        event.preventDefault();
        toggleFullscreen();
      }}
    >
      <DialogHeader className="pr-7">
        <DialogTitle className="[overflow-wrap:anywhere]">{problemTitle} whiteboard</DialogTitle>
        <DialogDescription>
          Sketch an approach, trace an example, or work through edge cases.
        </DialogDescription>
      </DialogHeader>
      <div
        className={fullscreen ? "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" : "space-y-3"}
      >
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
                style={{ backgroundColor: boardInk(value, isDark) }}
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
            disabled={drawingDisabled || (strokes.length === 0 && history.undo.length === 0)}
            onClick={undoDrawing}
          >
            <Undo2 aria-hidden="true" />
            Undo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={drawingDisabled || history.redo.length === 0}
            onClick={redoDrawing}
          >
            <Redo2 aria-hidden="true" />
            Redo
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
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="ml-auto"
            aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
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
                editDrawing([]);
              }}
            >
              Clear drawing
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmClear(false)}
            >
              Keep drawing
            </Button>
          </div>
        )}

        <canvas
          ref={canvasRef}
          aria-label={`Whiteboard for ${problemId}`}
          className={cn(
            "w-full touch-none rounded-lg border border-border bg-[var(--canvas)]",
            fullscreen ? "min-h-36 flex-1" : "h-[min(55dvh,28rem)]",
          )}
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
              syncMessage ||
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
      <DialogFooter>
        <Button type="button" variant="outline" disabled={saveState !== "idle"} onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </DialogContent>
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
        {open && (
          <WhiteboardEditor
            key={problemId}
            problemId={problemId}
            problemTitle={problemTitle}
            onCloseBlocked={setCloseBlocked}
            onClose={() => setOpen(false)}
          />
        )}
      </Dialog>
    </>
  );
}
