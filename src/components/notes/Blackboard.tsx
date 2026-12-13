import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Eraser, Pen, Redo2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";
import {
  MAX_BOARD_STROKES,
  MAX_STROKE_POINTS,
  type BoardPoint,
  type BoardStroke,
  type BoardTool,
  type InkColor,
} from "@/lib/personal-notes";

const palette = [
  { id: "ink", label: "Pen", token: "--foreground", swatch: "bg-foreground" },
  { id: "accent", label: "Accent pen", token: "--primary", swatch: "bg-primary" },
  { id: "green", label: "Green pen", token: "--success", swatch: "bg-success" },
  { id: "amber", label: "Amber pen", token: "--warning", swatch: "bg-warning" },
] as const;

function paintStroke(
  ctx: CanvasRenderingContext2D,
  stroke: BoardStroke,
  width: number,
  height: number,
  inks: Record<InkColor, string>,
) {
  const [first, ...rest] = stroke.points;
  const [firstX, firstY] = first;
  const lineWidth = Math.max(1.25, stroke.width * width);
  const color = stroke.tool === "eraser" ? "#000" : inks[stroke.tool];
  ctx.globalCompositeOperation = stroke.tool === "eraser" ? "destination-out" : "source-over";
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (rest.length === 0) {
    ctx.arc(firstX * width, firstY * height, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.moveTo(firstX * width, firstY * height);
  for (let i = 0; i < rest.length - 1; i++) {
    const [x, y] = rest[i];
    const [nextX, nextY] = rest[i + 1];
    ctx.quadraticCurveTo(
      x * width,
      y * height,
      ((x + nextX) / 2) * width,
      ((y + nextY) / 2) * height,
    );
  }
  const [x, y] = rest[rest.length - 1];
  ctx.lineTo(x * width, y * height);
  ctx.stroke();
}

export function Blackboard({
  strokes,
  onChange,
  onDrawingChange,
  disabled,
}: {
  strokes: BoardStroke[];
  onChange: (strokes: BoardStroke[]) => void;
  onDrawingChange: (drawing: boolean) => void;
  disabled: boolean;
}) {
  const { mode, preset, isArtworkEnabled } = useTheme();
  const [tool, setTool] = useState<BoardTool>("ink");
  const [width, setWidth] = useState(5);
  const [undoStack, setUndoStack] = useState<BoardStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<BoardStroke[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<{ pointer: number; stroke: BoardStroke } | null>(null);
  const requestPaint = useRef<() => void>(() => {});

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const style = getComputedStyle(element);
    const inks = Object.fromEntries(
      palette.map(({ id, token }) => [id, style.getPropertyValue(token).trim()]),
    ) as Record<InkColor, string>;
    // Keep completed strokes on a separate layer. A pointer move only redraws the active stroke.
    const layer = document.createElement("canvas");
    const backing = layer.getContext("2d");
    if (!backing) return;
    let frame = 0;
    let needsBacking = true;

    function paint() {
      frame = 0;
      if (!element || !context || !backing) return;
      const w = element.width;
      const h = element.height;
      if (needsBacking) {
        layer.width = w;
        layer.height = h;
        for (const stroke of strokes) paintStroke(backing, stroke, w, h, inks);
        needsBacking = false;
      }
      context.globalCompositeOperation = "source-over";
      context.clearRect(0, 0, w, h);
      context.drawImage(layer, 0, 0);
      if (active.current) paintStroke(context, active.current.stroke, w, h, inks);
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function resize() {
      if (!element) return;
      const { width: w, height: h } = element.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.max(1, Math.round(w * ratio));
      element.height = Math.max(1, Math.round(h * ratio));
      needsBacking = true;
      schedule();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(element);
    requestPaint.current = schedule;
    resize();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      requestPaint.current = () => {};
    };
  }, [strokes, mode, preset, isArtworkEnabled]);

  function commit(next: BoardStroke[]) {
    setUndoStack((items) => [...items, strokes].slice(-40));
    setRedoStack([]);
    onChange(next);
  }

  function undo() {
    const previous = undoStack.at(-1);
    if (!previous) return;
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, strokes]);
    onChange(previous);
  }

  function redo() {
    const next = redoStack.at(-1);
    if (!next) return;
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([...undoStack, strokes]);
    onChange(next);
  }

  function point(rect: DOMRect, x: number, y: number): BoardPoint {
    const clamp = (value: number) => Math.max(0, Math.min(value, 1));
    return [clamp((x - rect.left) / rect.width), clamp((y - rect.top) / rect.height)];
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (disabled || active.current || !event.isPrimary || event.button !== 0) return;
    if (strokes.length >= MAX_BOARD_STROKES) return;
    const rect = event.currentTarget.getBoundingClientRect();
    active.current = {
      pointer: event.pointerId,
      stroke: {
        tool,
        width: (tool === "eraser" ? width * 4 : width) / 700,
        points: [point(rect, event.clientX, event.clientY)],
      },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrawing(true);
    onDrawingChange(true);
    requestPaint.current();
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const current = active.current;
    if (!current || event.pointerId !== current.pointer) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const events = event.nativeEvent.getCoalescedEvents?.();
    const samples = events?.length ? events : [event];
    for (const { clientX, clientY } of samples) {
      const next = point(rect, clientX, clientY);
      const last = current.stroke.points.at(-1)!;
      if (Math.hypot(next[0] - last[0], next[1] - last[1]) >= 0.0015) {
        // Sample a long uninterrupted stroke evenly instead of dropping its tail.
        if (current.stroke.points.length === MAX_STROKE_POINTS) {
          current.stroke.points = current.stroke.points.filter((_, index) => index % 2 === 0);
        }
        current.stroke.points.push(next);
      }
    }
    requestPaint.current();
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    const current = active.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (event.type === "pointerup") move(event);
    active.current = null;
    setDrawing(false);
    onDrawingChange(false);
    commit([...strokes, current.stroke]);
  }

  const locked = disabled || drawing;

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-card p-2.5 sm:p-3">
        <div role="group" aria-label="Drawing tools" className="flex items-center gap-0.5">
          {palette.map(({ id, label, swatch }) => (
            <Button
              key={id}
              type="button"
              size="icon"
              variant={tool === id ? "secondary" : "ghost"}
              title={label}
              aria-label={label}
              aria-pressed={tool === id}
              disabled={locked}
              onClick={() => setTool(id)}
              className="size-9"
            >
              {id === "ink" ? (
                <Pen aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className={"size-3.5 rounded-full ring-1 ring-inset ring-foreground/20 " + swatch}
                />
              )}
            </Button>
          ))}
          <Button
            type="button"
            size="icon"
            variant={tool === "eraser" ? "secondary" : "ghost"}
            title="Eraser"
            aria-label="Eraser"
            aria-pressed={tool === "eraser"}
            disabled={locked}
            onClick={() => setTool("eraser")}
            className="size-9"
          >
            <Eraser aria-hidden="true" />
          </Button>
        </div>
        <label className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
          Width
          <input
            className="w-16 accent-primary"
            type="range"
            min="2"
            max="12"
            value={width}
            disabled={locked}
            onChange={(event) => setWidth(event.currentTarget.valueAsNumber)}
          />
        </label>
        <div role="group" aria-label="Board history" className="ml-auto flex gap-0.5">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            title="Undo stroke"
            aria-label="Undo stroke"
            disabled={locked || undoStack.length === 0}
            onClick={undo}
            className="size-9"
          >
            <Undo2 aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            title="Redo stroke"
            aria-label="Redo stroke"
            disabled={locked || redoStack.length === 0}
            onClick={redo}
            className="size-9"
          >
            <Redo2 aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            title="Clear board"
            aria-label="Clear board"
            disabled={locked || strokes.length === 0}
            onClick={() => commit([])}
            className="size-9"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="relative bg-surface-muted [background-image:radial-gradient(circle,color-mix(in_oklab,var(--muted-foreground)_26%,transparent)_1px,transparent_1px)] [background-size:18px_18px]">
        {strokes.length === 0 && !drawing && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid place-items-center"
          >
            <span className="rounded-md bg-surface/90 px-3 py-1.5 text-sm text-muted-foreground">
              Draw with a mouse, pen, or finger
            </span>
          </div>
        )}
        <canvas
          ref={canvas}
          className="relative block aspect-[3/2] w-full cursor-crosshair touch-none"
          aria-label="Blackboard drawing area"
          role="img"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        />
      </div>
      {strokes.length >= MAX_BOARD_STROKES && (
        <p role="status" className="border-t border-border p-2.5 text-xs text-muted-foreground">
          This board is full. Undo a stroke or start a new board.
        </p>
      )}
    </div>
  );
}
