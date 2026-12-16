import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
} from "react";
import {
  DEFAULT_SCENE_CAMERA,
  ORBIT_LIMITS,
  orbitCamera,
  type SceneCamera,
} from "@/lib/visualizations/camera";
import { graphNodes } from "@/lib/visualizations/graph";
import { treeLevel } from "@/lib/visualizations/tree";
import { useTheme } from "@/lib/theme";
import { arrayLegend, arrayMark } from "@/lib/visualizations/array-mark";
import { ChevronDown, RotateCcw } from "lucide-react";
import {
  distanceText,
  edgeKey,
  getWeightedEdgeLabels,
  weightedGraphLayout,
} from "@/lib/visualizations/weighted-graph";
import type {
  DijkstraFrame,
  GraphInput,
  GraphStep,
  SortingStep,
  TraceStep,
} from "@/lib/visualizations/types";
import {
  createSpatialProjection,
  drawBoxes,
  drawLabel,
  shade,
  type Point,
  type Projection,
  type SceneColor,
} from "./spatial-geometry";
import { drawTraceModel, traceColors, traceModels } from "./spatial-trace";

type WeightedView = { frame: DijkstraFrame; route: readonly string[]; scale: number };

type Scene =
  | { kind: "graph"; input: GraphInput; step: GraphStep; weighted?: WeightedView }
  | { kind: "array"; step: SortingStep }
  | { kind: "trace"; step: TraceStep; scale: number };

const arrayColors = {
  ordinary: "--muted-foreground",
  compared: "--warning",
  swapped: "--primary",
  complete: "--success",
  outside: "--border",
  pending: "--spatial-pending",
} as const;

const WEIGHTED_FLOOR = -85;

const graphColors = {
  Current: "--warning",
  Visited: "--primary",
  Frontier: "--spatial-pending",
  Unvisited: "--muted-foreground",
} as const;

const WIDTH = 680;
const HEIGHT = 320;

export function SpatialVisualization({
  scene,
  camera,
  setCamera,
}: {
  scene: Scene;
  camera: SceneCamera;
  setCamera: Dispatch<SetStateAction<SceneCamera>>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { mode, preset, isArtworkEnabled } = useTheme();
  const capture = useRef<{ id: number; x: number; y: number } | null>(null);
  const instructionsId = useId();
  const renderedCamera = useRef(camera);
  const renderedBars = useRef<number[]>([]);
  const graphMotion = useRef<{ step: GraphStep | DijkstraFrame; startedAt: number } | null>(null);
  const renderedDistances = useRef<Readonly<Record<string, number>>>({});
  const distanceMotion = useRef<{
    frame: DijkstraFrame;
    from: Readonly<Record<string, number>>;
    startedAt: number;
  } | null>(null);
  const [modelLabel, setModelLabel] = useState("");
  const trace = scene.kind === "trace" ? scene.step : undefined;
  const traceScale = scene.kind === "trace" ? scene.scale : 1;
  const models = useMemo(() => (trace ? traceModels(trace, traceScale) : []), [trace, traceScale]);
  const model =
    models.find(({ label }) => label === modelLabel) ??
    models.find((entry) => entry.kind === "chart" || entry.cells.length > 0) ??
    models[0];

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    capture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLCanvasElement>) {
    const drag = capture.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = (event.clientX - drag.x) * 0.65;
    const dy = event.pointerType === "touch" ? 0 : (event.clientY - drag.y) * 0.45;
    capture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    setCamera((previous) => orbitCamera(previous, dx, dy));
  }

  function releaseDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (capture.current?.id === event.pointerId) capture.current = null;
  }
  const legend =
    scene.kind === "graph"
      ? Object.entries(graphColors)
      : scene.kind === "array"
        ? arrayLegend(scene.step).map(([mark, label]) => [label, arrayColors[mark]])
        : model?.kind === "chart"
          ? []
          : [
              ["Active", traceColors.active],
              ["Completed", traceColors.complete],
              ["Skipped", traceColors.muted],
            ];

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const styles = getComputedStyle(canvas);
    const palette = new Map<string, string>();
    const color: SceneColor = (variable) => {
      const cached = palette.get(variable);
      if (cached) return cached;
      const value = styles.getPropertyValue(variable).trim() || "#64748b";
      palette.set(variable, value);
      return value;
    };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let lastTime = 0;
    const values = scene.kind === "array" ? scene.step.array : [];
    const previousBars = renderedBars.current;
    const tweenBars =
      values.length === previousBars.length &&
      values.some((value, index) => value !== previousBars[index]);
    const startedAt = performance.now();
    const graphStep = scene.kind === "graph" ? (scene.weighted?.frame ?? scene.step) : undefined;
    if (graphStep && graphMotion.current?.step !== graphStep) {
      graphMotion.current = { step: graphStep, startedAt };
    }
    const weighted = scene.kind === "graph" ? scene.weighted : undefined;
    if (weighted && distanceMotion.current?.frame !== weighted.frame) {
      distanceMotion.current = {
        frame: weighted.frame,
        from: renderedDistances.current,
        startedAt,
      };
    }
    const distanceTween = weighted && distanceMotion.current;
    const edgeStart =
      scene.kind === "graph" && scene.step.activeEdge ? graphMotion.current?.startedAt : undefined;

    function draw(now: number) {
      if (!canvas || !ctx) return;
      const resolution = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(canvas.clientWidth * resolution));
      const height = Math.max(1, Math.round(canvas.clientHeight * resolution));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const scale = Math.min(width / WIDTH, height / HEIGHT);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(
        scale,
        0,
        0,
        scale,
        (width - WIDTH * scale) / 2,
        (height - HEIGHT * scale) / 2,
      );

      const previous = renderedCamera.current;
      const yawDelta = ((camera.yaw - previous.yaw + 540) % 360) - 180;
      const pitchDelta = camera.pitch - previous.pitch;
      const zoomDelta = camera.zoom - previous.zoom;
      const moving =
        !reducedMotion.matches &&
        Math.max(Math.abs(yawDelta), Math.abs(pitchDelta), Math.abs(zoomDelta)) > 0.15;
      const elapsed = lastTime ? Math.min(48, now - lastTime) : 16;
      lastTime = now;
      const amount = 1 - Math.exp(-elapsed / 44);
      const view = moving
        ? {
            yaw: orbitCamera(previous, yawDelta * amount, 0).yaw,
            pitch: previous.pitch + pitchDelta * amount,
            zoom: previous.zoom + zoomDelta * amount,
          }
        : camera;
      renderedCamera.current = view;
      const project = createSpatialProjection(view, WIDTH, HEIGHT);
      const floor =
        scene.kind === "graph" && scene.weighted
          ? WEIGHTED_FLOOR
          : scene.kind === "array" && !scene.step.array.some((value) => value < 0)
            ? -62
            : model?.kind === "matrix"
              ? -32
              : -110;
      drawGrid(ctx, project, floor, shade(color("--primary"), 18, color("--border")));
      const progress =
        reducedMotion.matches || !tweenBars ? 1 : Math.max(0, Math.min(1, (now - startedAt) / 170));
      if (scene.kind === "array") {
        const eased = 1 - (1 - progress) ** 3;
        renderedBars.current =
          progress === 1
            ? values
            : values.map(
                (value, index) => previousBars[index] + (value - previousBars[index]) * eased,
              );
        drawArray(ctx, project, scene.step, renderedBars.current, color);
      }
      const edgeProgress =
        edgeStart === undefined || reducedMotion.matches
          ? 1
          : Math.max(0, Math.min(1, (now - edgeStart) / 225));
      const distanceProgress =
        reducedMotion.matches || !distanceTween || !Object.keys(distanceTween.from).length
          ? 1
          : Math.max(0, Math.min(1, (now - distanceTween.startedAt) / 220));
      if (weighted && distanceTween) {
        const ease = 1 - (1 - distanceProgress) ** 3;
        renderedDistances.current = Object.fromEntries(
          weighted.frame.graph.vertices.map((vertex) => {
            const target = weighted.frame.distances[vertex] ?? 0;
            const from = distanceTween.from[vertex] ?? target;
            return [vertex, from + (target - from) * ease];
          }),
        );
      }
      if (scene.kind === "graph") {
        drawGraph(
          ctx,
          project,
          scene.input,
          scene.step,
          color,
          edgeProgress,
          scene.weighted,
          renderedDistances.current,
        );
      }
      if (model) drawTraceModel(ctx, project, model, color);
      if (moving || progress < 1 || edgeProgress < 1 || distanceProgress < 1)
        frame = requestAnimationFrame(draw);
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }

    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    reducedMotion.addEventListener("change", schedule);
    schedule();
    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener("change", schedule);
      cancelAnimationFrame(frame);
    };
  }, [scene, model, camera, mode, preset, isArtworkEnabled]);

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="visualization-stage grid gap-2 px-2 pb-2 pt-3 text-foreground sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-2">
          {models.length > 1 ? (
            <label className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
              Display
              <select
                value={model?.label}
                onChange={(event) => setModelLabel(event.currentTarget.value)}
                className="min-h-8 min-w-0 max-w-full rounded-md border border-border bg-card px-2 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {models.map(({ label }) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
          ) : model ? (
            <span className="text-xs font-medium text-foreground">{model.label}</span>
          ) : null}
          <p id={instructionsId} className="ml-auto text-xs text-muted-foreground">
            {scene.kind === "graph" && scene.weighted
              ? "Drag to orbit. Height represents distance from the source."
              : "Drag to orbit"}
          </p>
        </div>
        <canvas
          ref={ref}
          width={WIDTH}
          height={HEIGHT}
          className="mx-auto block aspect-[17/8] min-h-40 w-full max-w-[740px] cursor-grab touch-pan-y active:cursor-grabbing"
          aria-describedby={instructionsId}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={releaseDrag}
          onPointerCancel={releaseDrag}
          onLostPointerCapture={releaseDrag}
          role="img"
          aria-label={["3D view", model?.label, scene.step.message].filter(Boolean).join(". ")}
        >
          {scene.step.message}
        </canvas>
        {model && model.kind !== "chart" && model.cells.length === 0 && (
          <p className="pb-2 text-center text-xs text-muted-foreground">Empty</p>
        )}
        {legend.length > 0 && (
          <ul
            className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
            aria-label="3D visual legend"
          >
            {legend.map(([label, color]) => (
              <li key={label} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full border border-border"
                  style={{ backgroundColor: "var(" + color + ")" }}
                />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>
      <details className="group border-t border-border/70 px-3 text-muted-foreground">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring">
          <ChevronDown
            aria-hidden="true"
            className="size-4 group-open:rotate-180 motion-safe:transition-transform"
          />
          Camera controls
        </summary>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 pb-3">
          <label className="flex items-center gap-2 text-xs">
            Rotate{" "}
            <input
              type="range"
              min={ORBIT_LIMITS.minYaw}
              max={ORBIT_LIMITS.maxYaw}
              value={Math.round(camera.yaw)}
              aria-valuetext={String(Math.round(camera.yaw)) + " degrees"}
              onChange={(e) => setCamera({ ...camera, yaw: e.target.valueAsNumber })}
              className="w-20 accent-primary"
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            Tilt{" "}
            <input
              type="range"
              min={ORBIT_LIMITS.minPitch}
              max={ORBIT_LIMITS.maxPitch}
              value={Math.round(camera.pitch)}
              aria-valuetext={String(Math.round(camera.pitch)) + " degrees"}
              onChange={(e) => setCamera({ ...camera, pitch: e.target.valueAsNumber })}
              className="w-20 accent-primary"
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            Zoom
            <input
              type="range"
              min={ORBIT_LIMITS.minZoom}
              max={ORBIT_LIMITS.maxZoom}
              step={5}
              value={camera.zoom}
              aria-valuetext={String(camera.zoom) + "%"}
              className="w-20 accent-primary"
              onChange={(e) => setCamera({ ...camera, zoom: e.target.valueAsNumber })}
            />
          </label>
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border px-2 text-xs text-foreground hover:bg-accent focus-visible:outline-2"
            onClick={() => setCamera(DEFAULT_SCENE_CAMERA)}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Reset view
          </button>
        </div>
      </details>
      {model && (
        <details className="group border-t border-border/70 px-3">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-xs font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
            <ChevronDown
              aria-hidden="true"
              className="size-4 group-open:rotate-180 motion-safe:transition-transform"
            />
            Scene values
          </summary>
          <ul aria-label={model.label} className="flex flex-wrap gap-1.5 pb-3 text-xs">
            {model.kind === "chart"
              ? model.values.map(({ label, value }) => (
                  <li key={label} className="rounded-md bg-surface-muted px-2 py-1">
                    {label}: {value}
                  </li>
                ))
              : model.cells.map(({ value, caption, tone }, index) => (
                  <li
                    key={index}
                    className="max-w-full [overflow-wrap:anywhere] rounded-md bg-surface-muted px-2 py-1"
                  >
                    {caption && <span className="text-muted-foreground">{caption} · </span>}
                    <span className="font-mono">{value}</span>
                    {tone && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {tone === "complete" ? "completed" : tone === "muted" ? "skipped" : tone}
                      </span>
                    )}
                  </li>
                ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  project: Projection,
  floor: number,
  stroke: string,
) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = -240; x <= 240; x += 48) {
    const front = project([x, floor, -116]);
    const back = project([x, floor, 116]);
    ctx.moveTo(front.x, front.y);
    ctx.lineTo(back.x, back.y);
  }
  for (let z = -96; z <= 96; z += 32) {
    const left = project([-260, floor, z]);
    const right = project([260, floor, z]);
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
  }
  ctx.stroke();
}

function drawArray(
  ctx: CanvasRenderingContext2D,
  project: Projection,
  step: SortingStep,
  heights: number[],
  color: SceneColor,
) {
  const scale = Math.max(1, ...step.array.map((value) => Math.abs(value)));
  if (step.array.length === 0) return;
  const spacing = Math.min(76, 540 / step.array.length);
  const width = spacing * 0.66;
  const base = step.array.some((value) => value < 0) ? 0 : -62;
  const bars = step.array.map((value, index) => {
    const x = (index - (step.array.length - 1) / 2) * spacing;
    const height = heights[index];
    const extent = height === 0 ? 2 : (height / scale) * 105;
    return {
      x,
      value,
      end: base + extent,
      box: {
        center: [x, base + extent / 2, 0] as Point,
        size: [width, Math.abs(extent), Math.min(width, 37)] as Point,
        fill: color(arrayColors[arrayMark(step, index)]),
      },
    };
  });
  const left = project([bars[0].x - width, base, 0]);
  const right = project([bars[bars.length - 1].x + width, base, 0]);
  ctx.strokeStyle = color("--muted-foreground");
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();
  ctx.setLineDash([]);

  drawBoxes(
    ctx,
    project,
    bars.map(({ box }) => box),
    color,
  );
  for (const { x, end, value } of bars) {
    const point = project([x, end, 0]);
    drawLabel(
      ctx,
      point.x,
      point.y + (value < 0 ? 14 : -13),
      String(value),
      color,
      bars.length > 13 ? 15 : 19,
    );
  }
}

function drawGraph(
  ctx: CanvasRenderingContext2D,
  project: Projection,
  input: GraphInput,
  step: GraphStep,
  color: SceneColor,
  edgeProgress: number,
  weighted: WeightedView | undefined,
  renderedDistances: Readonly<Record<string, number>>,
) {
  const nodes = graphNodes(input);
  const layout = weighted && weightedGraphLayout(weighted.frame.graph);
  const bases = new Map<string, ReturnType<Projection>>();
  const positions = new Map(
    nodes.map((id, index) => {
      const point = layout?.get(id);
      if (point && weighted) {
        const x = (point.x - 280) * 0.9;
        const z = (point.y - 190) * 0.92;
        const height = ((renderedDistances[id] ?? 0) / weighted.scale) * 116;
        bases.set(id, project([x, WEIGHTED_FLOOR, z]));
        return [id, project([x, WEIGHTED_FLOOR + 20 + height, z])] as const;
      }
      const angle = (2 * Math.PI * index) / nodes.length - Math.PI / 2;
      if (input.treeSlots) {
        const slot = input.treeSlots.indexOf(id);
        const { level, fraction } = treeLevel(slot);
        return [id, project([(fraction - 0.5) * 544, 90 - level * 55, (level - 1) * 32])] as const;
      }
      return [
        id,
        project([Math.cos(angle) * 200, Math.sin(angle) * 96, ((index % 3) - 1) * 43]),
      ] as const;
    }),
  );
  const route = weighted?.route ?? [];
  const pathEdges = new Set(route.slice(1).map((vertex, index) => edgeKey(route[index], vertex)));
  for (const [id, base] of bases) {
    const node = positions.get(id)!;
    ctx.strokeStyle = color("--muted-foreground");
    ctx.lineWidth = 0.8;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(node.x, node.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const [a, b] of input.edges) {
    const start = positions.get(a);
    const end = positions.get(b);
    if (!start || !end) continue;
    const active =
      (step.activeEdge?.[0] === a && step.activeEdge[1] === b) ||
      (step.activeEdge?.[0] === b && step.activeEdge[1] === a);
    const onPath = pathEdges.has(edgeKey(a, b));
    ctx.strokeStyle = color(active ? "--warning" : onPath ? "--primary" : "--muted-foreground");
    ctx.lineWidth = active || onPath ? 3 : 1.4;
    if (onPath && !active) ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (weighted) {
    for (const { x, y, weight } of getWeightedEdgeLabels(weighted.frame.graph, positions)) {
      drawLabel(ctx, x, y, String(weight), color, 14);
    }
  }
  if (step.activeEdge) {
    const from = positions.get(step.activeEdge[0]);
    const to = positions.get(step.activeEdge[1]);
    if (from && to) {
      const distance = 0.2 + 0.6 * (1 - (1 - edgeProgress) ** 2);
      ctx.fillStyle = color("--warning");
      ctx.beginPath();
      ctx.arc(
        from.x + (to.x - from.x) * distance,
        from.y + (to.y - from.y) * distance,
        5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  const ordered = [...positions].sort((a, b) => a[1].depth - b[1].depth);
  const radius = nodes.length > 17 ? 12 : nodes.length > 10 ? 16 : 22;
  for (const [id, pos] of ordered) {
    const r = radius * pos.factor;
    const state =
      id === step.current
        ? "Current"
        : step.visited.includes(id)
          ? "Visited"
          : step.frontier.includes(id)
            ? "Frontier"
            : "Unvisited";
    const fill = color(graphColors[state]);
    const gradient = ctx.createRadialGradient(
      pos.x - r * 0.35,
      pos.y - r * 0.4,
      0,
      pos.x,
      pos.y,
      r,
    );
    gradient.addColorStop(0, shade(fill, 35, "white"));
    gradient.addColorStop(0.36, fill);
    gradient.addColorStop(1, shade(fill, 52, color("--background")));
    ctx.fillStyle = gradient;
    ctx.strokeStyle = id === input.start ? color("--foreground") : fill;
    ctx.lineWidth = id === input.start ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = `700 ${radius === 12 ? 13 : id.length === 1 ? 22 : id.length < 4 ? 16 : 12}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = color("--background");
    ctx.lineWidth = 3;
    const label = id.length > 4 ? id.slice(0, 3) + "…" : id;
    ctx.strokeText(label, pos.x, pos.y);
    ctx.fillStyle = color("--foreground");
    ctx.fillText(label, pos.x, pos.y);
    if (weighted) {
      if (route.includes(id)) {
        ctx.strokeStyle = color("--primary");
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      drawLabel(ctx, pos.x, pos.y + r + 11, distanceText(weighted.frame.distances[id]), color, 15);
    }
  }
}
