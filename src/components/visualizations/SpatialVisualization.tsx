import { describeStep } from "./StepSummary";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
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
import { ChevronDown, Hand, Orbit, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { drawAccentHalo, drawCinematicBackdrop } from "./cinematic-stage";
import { playSceneFrames } from "./scene-frames";
import { pairScenePieces, type ScenePieces } from "./spatial-pieces";
import { useSpatialGestures } from "./use-spatial-gestures";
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
import { drawTraceModel, traceColors, traceModels, tracePieceId } from "./spatial-trace";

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
  const gestures = useSpatialGestures({ setCamera, width: WIDTH, height: HEIGHT });
  const { offsets, targets, requestPaint } = gestures;
  const [cinematic, setCinematic] = useState(true);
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

  const movable =
    scene.kind === "graph"
      ? graphNodes(scene.input).map((node) => ({ id: "node:" + node, label: "Vertex " + node }))
      : scene.kind === "array"
        ? scene.step.array.map((value, index) => ({
            id: "bar:" + index,
            label: "Index " + index + ": " + value,
          }))
        : model?.kind === "chart"
          ? model.values.map(({ label }, index) => ({
              id: tracePieceId(model.label, index),
              label,
            }))
          : (model?.cells.map(({ value }, index) => ({
              id: tracePieceId(model.label, index),
              label: "Cell " + (index + 1) + ": " + value,
            })) ?? []);
  const selectedPiece = movable.some(({ id }) => id === gestures.selection)
    ? gestures.selection
    : "";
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

    function draw(now: number, reducedMotion: boolean) {
      if (!canvas || !ctx) return false;
      const resolution = Math.min(
        canvas.clientWidth > 1000 ? 1.5 : 2,
        window.devicePixelRatio || 1,
      );
      const width = Math.max(1, Math.round(canvas.clientWidth * resolution));
      const height = Math.max(1, Math.round(canvas.clientHeight * resolution));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const scale = Math.min(width / WIDTH, height / HEIGHT);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (cinematic) {
        ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
        drawCinematicBackdrop(
          ctx,
          width / resolution,
          height / resolution,
          color,
          now / 1000,
          !reducedMotion,
        );
      }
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
        !reducedMotion &&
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
      const pieces = pairScenePieces(offsets.current);
      const floor =
        scene.kind === "graph" && scene.weighted
          ? WEIGHTED_FLOOR
          : scene.kind === "array" && !scene.step.array.some((value) => value < 0)
            ? -62
            : model?.kind === "matrix"
              ? -32
              : -110;
      drawGrid(
        ctx,
        project,
        floor,
        shade(color("--primary"), cinematic ? 42 : 18, color("--border")),
      );
      const progress =
        reducedMotion || !tweenBars ? 1 : Math.max(0, Math.min(1, (now - startedAt) / 170));
      if (scene.kind === "array") {
        const eased = 1 - (1 - progress) ** 3;
        renderedBars.current =
          progress === 1
            ? values
            : values.map(
                (value, index) => previousBars[index] + (value - previousBars[index]) * eased,
              );
        drawArray(ctx, project, scene.step, renderedBars.current, color, pieces, cinematic);
      }
      const edgeProgress =
        edgeStart === undefined || reducedMotion
          ? 1
          : Math.max(0, Math.min(1, (now - edgeStart) / 225));
      const distanceProgress =
        reducedMotion || !distanceTween || !Object.keys(distanceTween.from).length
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
          pieces,
          cinematic,
        );
      }
      if (model) drawTraceModel(ctx, project, model, color, pieces);
      targets.current = pieces.targets;
      return moving || progress < 1 || edgeProgress < 1 || distanceProgress < 1;
    }

    const frames = playSceneFrames(canvas, cinematic, draw);
    requestPaint.current = frames.invalidate;
    return () => {
      frames.destroy();
      requestPaint.current = () => {};
    };
  }, [
    scene,
    model,
    camera,
    mode,
    preset,
    isArtworkEnabled,
    cinematic,
    offsets,
    targets,
    requestPaint,
  ]);

  const graphicsControl = (
    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      Graphics
      <select
        aria-label="3D graphics"
        value={cinematic ? "cinematic" : "simple"}
        onChange={(event) => setCinematic(event.currentTarget.value === "cinematic")}
        className="min-h-8 rounded-md border border-border bg-card px-1.5 text-foreground"
      >
        <option value="cinematic">Cinematic</option>
        <option value="simple">Simple</option>
      </select>
    </label>
  );
  const displayControl =
    models.length > 1 ? (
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
    ) : null;
  const pieceControl = gestures.tool === "move" && movable.length > 0 && (
    <label className="flex flex-wrap items-center gap-2 px-2 text-xs text-muted-foreground">
      Pick a piece
      <select
        value={selectedPiece}
        onChange={(event) => {
          gestures.setSelection(event.currentTarget.value);
          if (event.currentTarget.value) ref.current?.focus({ preventScroll: true });
        }}
        className="min-h-8 max-w-full rounded-md border border-border bg-card px-2 text-foreground"
      >
        <option value="">Choose a piece</option>
        {movable.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  const cameraControls = (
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
  );

  return (
    <div className="lesson-graphic-container min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="visualization-stage lesson-spatial-stage grid gap-2 px-2 pb-2 pt-3 text-foreground sm:px-4">
        <div className="lesson-inline-only flex min-w-0 flex-wrap items-center justify-between gap-2 px-2">
          <div
            role="group"
            aria-label="3D touch tools"
            className="flex flex-wrap items-center gap-1.5"
          >
            <Button
              type="button"
              size="sm"
              variant={gestures.tool === "orbit" ? "secondary" : "outline"}
              aria-pressed={gestures.tool === "orbit"}
              onClick={() => gestures.setTool("orbit")}
            >
              <Orbit aria-hidden="true" /> Orbit
            </Button>
            <Button
              type="button"
              size="sm"
              variant={gestures.tool === "move" ? "secondary" : "outline"}
              aria-pressed={gestures.tool === "move"}
              disabled={!movable.length}
              onClick={() => gestures.setTool("move")}
            >
              <Hand aria-hidden="true" /> Move pieces
            </Button>
            {gestures.modified && (
              <Button type="button" size="sm" variant="ghost" onClick={gestures.reset}>
                Reset pieces
              </Button>
            )}
          </div>
          {graphicsControl}
          {displayControl}
          <p id={instructionsId} className="ml-auto text-xs text-muted-foreground">
            {gestures.tool === "move"
              ? "Drag a piece, or choose one and use the arrow keys. Playback stays the same."
              : "Drag or use arrow keys to orbit. Pinch to zoom in fullscreen."}
            {scene.kind === "graph" &&
              scene.weighted &&
              " Height represents distance from the source."}
          </p>
        </div>
        <div className="lesson-inline-only">{pieceControl}</div>
        <div
          className="lesson-stage-tools lesson-immersive-only"
          role="group"
          aria-label="3D stage tools"
        >
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Orbit"
            title="Orbit"
            aria-pressed={gestures.tool === "orbit"}
            onClick={() => gestures.setTool("orbit")}
          >
            <Orbit aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Move pieces"
            title="Move pieces"
            aria-pressed={gestures.tool === "move"}
            disabled={!movable.length}
            onClick={() => gestures.setTool("move")}
          >
            <Hand aria-hidden="true" />
          </Button>
          {gestures.modified && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Reset pieces"
              title="Reset pieces"
              onClick={gestures.reset}
            >
              <RotateCcw aria-hidden="true" />
            </Button>
          )}
          <details className="lesson-immersive-options">
            <summary aria-label="3D settings" title="3D settings">
              <SlidersHorizontal aria-hidden="true" />
            </summary>
            <div className="lesson-immersive-popover">
              {graphicsControl}
              {displayControl}
              {pieceControl}
              {cameraControls}
            </div>
          </details>
        </div>
        <canvas
          ref={ref}
          width={WIDTH}
          height={HEIGHT}
          className={
            "lesson-spatial-canvas mx-auto block aspect-[17/8] min-h-40 w-full max-w-[920px] rounded-xl border border-border/45 focus-visible:outline-2 focus-visible:outline-ring " +
            (gestures.tool === "move"
              ? "touch-none cursor-move"
              : "cursor-grab touch-pan-y active:cursor-grabbing")
          }
          tabIndex={0}
          data-spatial-tool={gestures.tool}
          aria-describedby={instructionsId}
          onPointerDown={gestures.start}
          onPointerMove={gestures.move}
          onPointerUp={gestures.end}
          onPointerCancel={gestures.end}
          onLostPointerCapture={gestures.end}
          onKeyDown={gestures.onKeyDown}
          role="img"
          aria-label={["3D view", model?.label, describeStep(scene.step)].filter(Boolean).join(". ")}
        >
          {scene.step.message}
        </canvas>
        {model && model.kind !== "chart" && model.cells.length === 0 && (
          <p className="lesson-inline-only pb-2 text-center text-xs text-muted-foreground">Empty</p>
        )}
        {legend.length > 0 && (
          <ul
            className="lesson-inline-only flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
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
        {cameraControls}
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
  pieces: ScenePieces,
  cinematic: boolean,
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
      id: "bar:" + index,
      value,
      end: base + extent,
      box: pieces.box(
        "bar:" + index,
        {
          center: [x, base + extent / 2, 0] as Point,
          size: [width, Math.abs(extent), Math.min(width, 37)] as Point,
          fill: color(arrayColors[arrayMark(step, index)]),
        },
        project,
      ),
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

  if (cinematic && step.comparing) {
    for (const index of step.comparing) {
      const bar = bars[index];
      if (!bar) continue;
      const head = pieces.shift(bar.id, project([bar.x, bar.end, 0]));
      drawAccentHalo(ctx, head.x, head.y, 14 + width * 0.35, bar.box.fill);
    }
  }
  drawBoxes(
    ctx,
    project,
    bars.map(({ box }) => box),
    color,
  );
  for (const { x, end, value, id } of bars) {
    const point = pieces.shift(id, project([x, end, 0]));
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
  pieces: ScenePieces,
  cinematic: boolean,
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
  for (const [id, point] of positions) positions.set(id, pieces.shift("node:" + id, point));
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
    pieces.circle("node:" + id, pos, r);
    const state =
      id === step.current
        ? "Current"
        : step.visited.includes(id)
          ? "Visited"
          : step.frontier.includes(id)
            ? "Frontier"
            : "Unvisited";
    const fill = color(graphColors[state]);
    if (cinematic && (state === "Current" || route.includes(id))) {
      drawAccentHalo(ctx, pos.x, pos.y, r, fill);
    }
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
