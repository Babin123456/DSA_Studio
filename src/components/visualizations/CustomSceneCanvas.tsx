import { useEffect, useRef, type PointerEvent } from "react";
import { useTheme } from "@/lib/theme";
import { orbitCamera, type SceneCamera } from "@/lib/visualizations/camera";
import {
  clampPosition,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  type CustomScene,
  type SceneObject,
} from "@/lib/visualizations/custom-scene";
import { drawCustomScene, sceneProjection, type HitRegion } from "./custom-scene-renderer";

function fit(width: number, height: number) {
  const scale = Math.min(width / SCENE_WIDTH, height / SCENE_HEIGHT);
  return {
    scale,
    left: (width - SCENE_WIDTH * scale) / 2,
    top: (height - SCENE_HEIGHT * scale) / 2,
  };
}

type Gesture =
  | { kind: "orbit"; x: number; y: number; camera: SceneCamera }
  | { kind: "move"; x: number; y: number; object: SceneObject; changed: boolean };

const keyboardDirections: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

export function CustomSceneCanvas({
  scene,
  selection,
  spatial,
  camera,
  setCamera,
  select,
  move,
  instructions,
}: {
  scene: CustomScene;
  selection: string | null;
  spatial: boolean;
  camera: SceneCamera;
  setCamera: (camera: SceneCamera) => void;
  select: (id: string | null) => void;
  move: (object: SceneObject, x: number, y: number, record: boolean) => void;
  instructions: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const regions = useRef<HitRegion[]>([]);
  const gesture = useRef<Gesture | null>(null);
  const { mode, preset } = useTheme();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const styles = getComputedStyle(canvas);
    const palette = new Map<string, string>();
    function color(variable: string) {
      const value =
        palette.get(variable) ?? (styles.getPropertyValue(variable).trim() || "#70849b");
      palette.set(variable, value);
      return value;
    }
    function render() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const { scale, left, top } = fit(width, height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(scale, 0, 0, scale, left, top);
      regions.current = drawCustomScene(
        ctx,
        scene,
        selection,
        spatial,
        sceneProjection(spatial, camera),
        color,
      );
    }
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    render();
    return () => observer.disconnect();
  }, [scene, selection, spatial, camera, mode, preset]);

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = event.currentTarget.getBoundingClientRect();
    const { scale, left, top } = fit(box.width, box.height);
    const x = (event.clientX - box.left - left) / scale;
    const y = (event.clientY - box.top - top) / scale;
    const hit = [...regions.current]
      .reverse()
      .find(
        (region) =>
          x >= region.left - 7 &&
          x <= region.right + 7 &&
          y >= region.top - 7 &&
          y <= region.bottom + 7,
      );
    const object = scene.objects.find(({ id }) => id === hit?.id);
    select(object?.id ?? null);
    if (spatial) {
      gesture.current = { kind: "orbit", x: event.clientX, y: event.clientY, camera };
    } else if (object) {
      gesture.current = {
        kind: "move",
        x: event.clientX,
        y: event.clientY,
        object,
        changed: false,
      };
    }
  }

  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current;
    if (!active || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (active.kind === "orbit") {
      setCamera(orbitCamera(active.camera, dx * 0.55, dy * 0.4));
      return;
    }
    if (!active.changed && Math.hypot(dx, dy) < 3) return;
    const { scale } = fit(event.currentTarget.clientWidth, event.currentTarget.clientHeight);
    const factor = scale * (camera.zoom / 100);
    move(
      active.object,
      active.object.x + dx / factor,
      active.object.y - dy / factor,
      !active.changed,
    );
    active.changed = true;
  }

  return (
    <canvas
      ref={ref}
      tabIndex={0}
      aria-label={spatial ? "3D scene canvas" : "2D scene canvas"}
      aria-describedby={instructions}
      className="block h-[clamp(17rem,51vh,36rem)] w-full touch-none cursor-crosshair focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-3px]"
      onPointerDown={start}
      onPointerMove={drag}
      onPointerUp={() => {
        gesture.current = null;
      }}
      onPointerCancel={() => {
        gesture.current = null;
      }}
      onLostPointerCapture={() => {
        gesture.current = null;
      }}
      onKeyDown={(event) => {
        const offset = keyboardDirections[event.key];
        if (!offset) return;
        const [dx, dy] = offset;
        if (spatial) setCamera(orbitCamera(camera, dx * 12, dy * 8));
        else {
          const object = scene.objects.find(({ id }) => id === selection);
          if (!object) return;
          const step = event.shiftKey ? 20 : 5;
          move(
            object,
            clampPosition("x", object.x + dx * step),
            clampPosition("y", object.y + dy * step),
            true,
          );
        }
        event.preventDefault();
      }}
    />
  );
}
