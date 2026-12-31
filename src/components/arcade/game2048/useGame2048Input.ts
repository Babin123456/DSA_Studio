import { useEffect, useRef, type RefObject } from "react";
import type { Direction } from "./engine";

const SWIPE_THRESHOLD_PX = 24;

interface InputOptions {
  rootRef: RefObject<HTMLElement | null>;
  boardRef: RefObject<HTMLElement | null>;
  blocked: boolean;
  confirmingRestart: boolean;
  onMove: (direction: Direction) => void;
  onCancelRestart: () => void;
}

function getDirectionFromKey(event: KeyboardEvent): Direction | null {
  switch (event.code) {
    case "ArrowUp":
    case "KeyW":
      return "up";
    case "ArrowDown":
    case "KeyS":
      return "down";
    case "ArrowLeft":
    case "KeyA":
      return "left";
    case "ArrowRight":
    case "KeyD":
      return "right";
  }
  switch (event.key) {
    case "ArrowUp":
    case "w":
    case "W":
      return "up";
    case "ArrowDown":
    case "s":
    case "S":
      return "down";
    case "ArrowLeft":
    case "a":
    case "A":
      return "left";
    case "ArrowRight":
    case "d":
    case "D":
      return "right";
    default:
      return null;
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || Boolean(target.closest("input, textarea, select"));
}

export function useGame2048Input({
  rootRef,
  boardRef,
  blocked,
  confirmingRestart,
  onMove,
  onCancelRestart,
}: InputOptions) {
  const latestRef = useRef({ blocked, confirmingRestart, onMove, onCancelRestart });
  const pointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressEscapeRepeatRef = useRef(false);

  useEffect(() => {
    latestRef.current = { blocked, confirmingRestart, onMove, onCancelRestart };
  }, [blocked, confirmingRestart, onMove, onCancelRestart]);

  useEffect(() => {
    const scope = rootRef.current?.closest<HTMLElement>('[role="dialog"]') ?? rootRef.current;
    if (!scope) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      const latest = latestRef.current;

      if (event.key === "Escape") {
        if (latest.confirmingRestart) {
          event.preventDefault();
          event.stopPropagation();
          suppressEscapeRepeatRef.current = true;
          latest.onCancelRestart();
          return;
        }
        if (event.repeat && suppressEscapeRepeatRef.current) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }

      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (isEditableTarget(event.target)) return;

      const direction = getDirectionFromKey(event);
      if (!direction) return;

      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !latest.blocked && !latest.confirmingRestart) {
        latest.onMove(direction);
      }
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (event.key === "Escape") {
        suppressEscapeRepeatRef.current = false;
      }
    }

    scope.addEventListener("keydown", handleKeyDown, true);
    scope.addEventListener("keyup", handleKeyUp, true);
    return () => {
      suppressEscapeRepeatRef.current = false;
      scope.removeEventListener("keydown", handleKeyDown, true);
      scope.removeEventListener("keyup", handleKeyUp, true);
    };
  }, [rootRef]);

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;

    function releaseCapture(pointerId: number) {
      if (!board) return;
      try {
        if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId);
      } catch {
        // Synthetic events may not register an active pointer capture.
      }
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.isPrimary === false) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointerRef.current !== null) return;
      const latest = latestRef.current;
      if (latest.blocked || latest.confirmingRestart) return;
      if (event.target instanceof Element && event.target.closest("button, a, .game2048-overlay")) {
        return;
      }
      const pointerId = event.pointerId ?? 0;
      pointerRef.current = { id: pointerId, x: event.clientX, y: event.clientY };
      try {
        board?.setPointerCapture(pointerId);
      } catch {
        // Ignore capture errors on synthetic events.
      }
    }

    function handlePointerUp(event: PointerEvent) {
      const start = pointerRef.current;
      const pointerId = event.pointerId ?? 0;
      if (!start || start.id !== pointerId) return;
      pointerRef.current = null;
      releaseCapture(pointerId);

      const latest = latestRef.current;
      if (latest.blocked || latest.confirmingRestart) return;

      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (Math.max(absX, absY) < SWIPE_THRESHOLD_PX) return;

      if (absX >= absY) {
        latest.onMove(dx > 0 ? "right" : "left");
      } else {
        latest.onMove(dy > 0 ? "down" : "up");
      }
    }

    function handlePointerCancel(event: PointerEvent) {
      const pointerId = event.pointerId ?? 0;
      if (pointerRef.current?.id === pointerId) {
        pointerRef.current = null;
        releaseCapture(pointerId);
      }
    }

    board.addEventListener("pointerdown", handlePointerDown);
    board.addEventListener("pointerup", handlePointerUp);
    board.addEventListener("pointercancel", handlePointerCancel);

    return () => {
      pointerRef.current = null;
      board.removeEventListener("pointerdown", handlePointerDown);
      board.removeEventListener("pointerup", handlePointerUp);
      board.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, [boardRef]);
}
