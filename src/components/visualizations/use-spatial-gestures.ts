import {
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
  type SetStateAction,
} from "react";
import { orbitCamera, ORBIT_LIMITS, type SceneCamera } from "@/lib/visualizations/camera";
import {
  constrainOffset,
  locatePiece,
  noOffset,
  type Offset,
  type PieceTarget,
} from "./spatial-pieces";

type Drag =
  | { kind: "orbit"; pointer: number; point: Offset }
  | {
      kind: "piece";
      pointer: number;
      id: string;
      start: Offset;
      offset: Offset;
      target: PieceTarget;
    };

const directions: Partial<Record<string, Offset>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export function useSpatialGestures({
  setCamera,
  width,
  height,
}: {
  setCamera: Dispatch<SetStateAction<SceneCamera>>;
  width: number;
  height: number;
}) {
  const targets = useRef<PieceTarget[]>([]);
  const offsets = useRef(new Map<string, Offset>());
  const requestPaint = useRef<() => void>(() => {});
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, Offset>());
  const [tool, setTool] = useState<"orbit" | "move">("orbit");
  const [selection, setSelection] = useState("");
  const [modified, setModified] = useState(false);

  function scenePoint(event: PointerEvent<HTMLCanvasElement>): Offset {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(box.width / width, box.height / height) || 1;
    return {
      x: (event.clientX - box.left - (box.width - width * scale) / 2) / scale,
      y: (event.clientY - box.top - (box.height - height * scale) / 2) / scale,
    };
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || (event.pointerType !== "touch" && !event.isPrimary)) return;
    const { pointerId } = event;
    if (tool === "move") {
      if (!event.isPrimary) return;
      const start = scenePoint(event);
      const hit = locatePiece(targets.current, start);
      if (!hit) return;
      setSelection(hit.id);
      event.currentTarget.focus({ preventScroll: true });
      drag.current = {
        kind: "piece",
        pointer: pointerId,
        id: hit.id,
        start,
        offset: offsets.current.get(hit.id) ?? noOffset,
        target: hit,
      };
    } else {
      const point = { x: event.clientX, y: event.clientY };
      pointers.current.set(pointerId, point);
      if (event.isPrimary) drag.current = { kind: "orbit", pointer: pointerId, point };
    }
    event.currentTarget.setPointerCapture(pointerId);
  }

  function place(id: string, offset: Offset, target: PieceTarget, previous: Offset) {
    offsets.current.set(id, constrainOffset(offset, target, previous, width, height));
    setModified(true);
    requestPaint.current();
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = drag.current;
    if (active?.kind === "piece") {
      if (event.pointerId !== active.pointer) return;
      const point = scenePoint(event);
      place(
        active.id,
        {
          x: active.offset.x + point.x - active.start.x,
          y: active.offset.y + point.y - active.start.y,
        },
        active.target,
        active.offset,
      );
      return;
    }

    const point = { x: event.clientX, y: event.clientY };
    const lastPoint = pointers.current.get(event.pointerId);
    if (!lastPoint) return;
    pointers.current.set(event.pointerId, point);
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    if (other && event.pointerType === "touch") {
      const before = Math.hypot(lastPoint.x - other.x, lastPoint.y - other.y);
      const after = Math.hypot(point.x - other.x, point.y - other.y);
      if (before > 12) {
        setCamera((current) => ({
          ...current,
          zoom: Math.max(
            ORBIT_LIMITS.minZoom,
            Math.min(ORBIT_LIMITS.maxZoom, (current.zoom * after) / before),
          ),
        }));
      }
      if (active?.pointer === event.pointerId) active.point = point;
      return;
    }
    if (active?.kind !== "orbit" || active.pointer !== event.pointerId) return;
    const fullscreen = event.currentTarget.closest(
      '[data-lesson-presentation]:not([data-lesson-presentation="inline"])',
    );
    const yaw = (point.x - active.point.x) * 0.64;
    const pitch =
      event.pointerType !== "touch" || fullscreen ? (point.y - active.point.y) * 0.43 : 0;
    active.point = point;
    setCamera((current) => orbitCamera(current, yaw, pitch));
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(event.pointerId);
    if (drag.current?.pointer === event.pointerId) {
      const remaining = pointers.current.entries().next().value;
      drag.current = remaining
        ? { kind: "orbit", pointer: remaining[0], point: remaining[1] }
        : null;
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = directions[event.key];
    if (!direction) return;
    if (tool === "move") {
      const target = targets.current.find(({ id }) => id === selection);
      if (!target) return;
      const offset = offsets.current.get(target.id) ?? noOffset;
      const size = event.shiftKey ? 20 : 7;
      place(
        target.id,
        { x: offset.x + direction.x * size, y: offset.y + direction.y * size },
        target,
        offset,
      );
    } else {
      setCamera((camera) => orbitCamera(camera, direction.x * 12, direction.y * 8));
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function reset() {
    offsets.current.clear();
    setModified(false);
    requestPaint.current();
  }

  return {
    targets,
    offsets,
    requestPaint,
    tool,
    setTool,
    selection,
    setSelection,
    modified,
    reset,
    start,
    move,
    end,
    onKeyDown,
  };
}
