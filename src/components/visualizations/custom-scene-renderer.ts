import type { SceneCamera } from "@/lib/visualizations/camera";
import {
  hasValues,
  isSolid,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  type CustomScene,
  type SceneConnection,
  type SceneObject,
} from "@/lib/visualizations/custom-scene";
import {
  createSpatialProjection,
  drawBoxes,
  drawLabel,
  shade,
  type Point,
  type ProjectedPoint,
  type Projection,
  type SceneColor,
} from "./spatial-geometry";

export interface HitRegion {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function sceneProjection(spatial: boolean, camera: SceneCamera): Projection {
  if (spatial) return createSpatialProjection(camera, SCENE_WIDTH, SCENE_HEIGHT);
  const factor = camera.zoom / 100;
  return ([x, y, z]) => ({
    x: SCENE_WIDTH / 2 + x * factor,
    y: SCENE_HEIGHT / 2 - y * factor,
    depth: z,
    factor,
  });
}

type Surface = { points: ProjectedPoint[]; fill: string };

function paintPolygon(ctx: CanvasRenderingContext2D, { points, fill }: Surface) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function outline(kind: SceneObject["kind"], width: number, height: number): [number, number][] {
  const w = width / 2;
  const h = height / 2;
  if (kind === "triangle" || kind === "pyramid")
    return [
      [0, h],
      [-w, -h],
      [w, -h],
    ];
  if (kind === "circle" || kind === "sphere" || kind === "cylinder" || kind === "node") {
    return Array.from({ length: 32 }, (_, index) => {
      const angle = (index * Math.PI) / 16;
      return [Math.cos(angle) * w, Math.sin(angle) * h];
    });
  }
  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
  ];
}

function getObjectCells(object: SceneObject) {
  const isStack = object.kind === "stack";
  const values = hasValues(object.kind) && object.values.length ? object.values : [""];
  const width =
    hasValues(object.kind) || object.kind === "rectangle" || object.kind === "box"
      ? object.size * 1.24
      : object.size;
  const offsets = (index: number) => index - (values.length - 1) / 2;
  return values.map((value, index) => ({
    value,
    width,
    height: object.size,
    center: [
      object.x + (isStack ? 0 : offsets(index) * (width + 5)),
      object.y + (isStack ? offsets(index) * (object.size + 5) : 0),
      object.z,
    ] satisfies Point,
  }));
}

function bounds(id: string, points: { x: number; y: number }[]): HitRegion {
  return {
    id,
    left: Math.min(...points.map(({ x }) => x)),
    right: Math.max(...points.map(({ x }) => x)),
    top: Math.min(...points.map(({ y }) => y)),
    bottom: Math.max(...points.map(({ y }) => y)),
  };
}

function depth(points: ProjectedPoint[]) {
  return points.reduce((sum, point) => sum + point.depth, 0) / points.length;
}

function drawSolid(
  ctx: CanvasRenderingContext2D,
  object: SceneObject,
  project: Projection,
  color: SceneColor,
) {
  const { x, y, z, size, depth: thickness, kind, color: fill } = object;
  const radius = size / 2;
  const center = project([x, y, z]);
  if (kind === "sphere") {
    const r = radius * center.factor;
    const lighting = ctx.createRadialGradient(
      center.x - r * 0.32,
      center.y - r * 0.37,
      r * 0.1,
      center.x,
      center.y,
      r,
    );
    lighting.addColorStop(0, shade(fill, 48, "#ffffff"));
    lighting.addColorStop(0.57, fill);
    lighting.addColorStop(1, shade(fill, 48, "#13233a"));
    ctx.beginPath();
    ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
    ctx.fillStyle = lighting;
    ctx.fill();
    ctx.stroke();
    return [
      { x: center.x - r, y: center.y - r },
      { x: center.x + r, y: center.y + r },
    ];
  }
  if (kind === "box") {
    const w = size * 0.62;
    const d = thickness / 2;
    drawBoxes(ctx, project, [{ center: [x, y, z], size: [w * 2, size, thickness], fill }], color);
    return ([-w, w] as const).flatMap((dx) =>
      ([-radius, radius] as const).flatMap((dy) =>
        ([-d, d] as const).map((dz) => project([x + dx, y + dy, z + dz])),
      ),
    );
  }

  const sides = kind === "pyramid" ? 4 : 24;
  const ring = Array.from({ length: sides }, (_, index): [number, number] => {
    const angle = (index * 2 * Math.PI) / sides + (kind === "pyramid" ? Math.PI / 4 : 0);
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * (thickness / 2)];
  });
  const bottom = ring.map(([px, pz]) => project([px, y - radius, pz]));
  const apex = project([x, y + radius, z]);
  const top = kind === "pyramid" ? [] : ring.map(([px, pz]) => project([px, y + radius, pz]));
  const surfaces: Surface[] = [
    { points: bottom, fill: shade(fill, 59, "#13233a") },
    ...bottom.map((point, index) => {
      const next = (index + 1) % sides;
      return {
        points:
          kind === "pyramid"
            ? [point, bottom[next], apex]
            : [point, bottom[next], top[next], top[index]],
        fill: shade(fill, 67 + Math.cos((index * 2 * Math.PI) / sides) * 25, "#172640"),
      };
    }),
  ];
  if (top.length) surfaces.push({ points: top, fill: shade(fill, 70, "#ffffff") });
  for (const surface of surfaces.sort((a, b) => depth(a.points) - depth(b.points))) {
    paintPolygon(ctx, surface);
  }
  return [...bottom, ...top, apex];
}

function drawObject(
  ctx: CanvasRenderingContext2D,
  object: SceneObject,
  spatial: boolean,
  project: Projection,
  color: SceneColor,
) {
  const center = project([object.x, object.y, object.z]);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = shade(object.color, 52, color("--foreground"));
  if (object.kind === "text") {
    ctx.font = `650 ${Math.min(42, object.size * 0.24) * center.factor}px system-ui`;
    const width = Math.max(24, ctx.measureText(object.label).width);
    const height = Math.max(18, object.size * 0.32 * center.factor);
    return bounds(object.id, [
      { x: center.x - width / 2, y: center.y - height / 2 },
      { x: center.x + width / 2, y: center.y + height / 2 },
    ]);
  }
  if (spatial && isSolid(object.kind)) {
    return bounds(object.id, drawSolid(ctx, object, project, color));
  }
  const points = getObjectCells(object).flatMap(({ center: [x, y, z], width, height }) => {
    const polygon = outline(object.kind, width, height).map(([dx, dy]) =>
      project([x + dx, y + dy, z]),
    );
    paintPolygon(ctx, { points: polygon, fill: shade(object.color, 53, color("--card")) });
    return polygon;
  });
  return bounds(object.id, points);
}

function drawConnection(
  ctx: CanvasRenderingContext2D,
  connection: SceneConnection,
  a: SceneObject,
  b: SceneObject,
  project: Projection,
  color: SceneColor,
  selected: boolean,
) {
  const from = project([a.x, a.y, a.z]);
  const to = project([b.x, b.y, b.z]);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < 1) return;
  const dx = (to.x - from.x) / length;
  const dy = (to.y - from.y) / length;
  const fromGap = Math.min(length / 3, (a.size / 2 + 5) * from.factor);
  const toGap = Math.min(length / 3, (b.size / 2 + 5) * to.factor);
  const endX = to.x - dx * toGap;
  const endY = to.y - dy * toGap;
  const stroke = shade(connection.color, 70, color("--foreground"));
  ctx.strokeStyle = stroke;
  ctx.lineWidth = selected ? 4 : 2;
  ctx.beginPath();
  ctx.moveTo(from.x + dx * fromGap, from.y + dy * fromGap);
  ctx.lineTo(endX, endY);
  if (connection.directed) {
    ctx.lineTo(endX - dx * 10 - dy * 5, endY - dy * 10 + dx * 5);
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - dx * 10 + dy * 5, endY - dy * 10 - dx * 5);
  }
  ctx.stroke();
  if (connection.label) {
    drawLabel(
      ctx,
      (from.x + to.x) / 2 - dy * 12,
      (from.y + to.y) / 2 + dx * 12,
      connection.label,
      color,
      13,
    );
  }
}

function grid(
  ctx: CanvasRenderingContext2D,
  project: Projection,
  spatial: boolean,
  color: SceneColor,
) {
  ctx.lineWidth = 1;
  for (let i = -9; i <= 9; i++) {
    ctx.strokeStyle = shade(
      color(i === 0 ? "--primary" : "--foreground"),
      i === 0 ? 32 : 11,
      "transparent",
    );
    ctx.beginPath();
    const value = i * 42;
    const vertical = spatial ? -130 : value;
    const lines: [Point, Point][] = spatial
      ? [
          [
            [value, vertical, -380],
            [value, vertical, 380],
          ],
          [
            [-380, vertical, value],
            [380, vertical, value],
          ],
        ]
      : [
          [
            [value, -230, 0],
            [value, 230, 0],
          ],
          [
            [-380, vertical, 0],
            [380, vertical, 0],
          ],
        ];
    for (const [a, b] of lines) {
      const from = project(a);
      const to = project(b);
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    }
    ctx.stroke();
  }
}

export function drawCustomScene(
  ctx: CanvasRenderingContext2D,
  scene: CustomScene,
  selectedId: string | null,
  spatial: boolean,
  project: Projection,
  color: SceneColor,
): HitRegion[] {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  grid(ctx, project, spatial, color);
  const objects = new Map(scene.objects.map((object) => [object.id, object]));
  for (const connection of scene.connections) {
    const a = objects.get(connection.from);
    const b = objects.get(connection.to);
    if (a && b) drawConnection(ctx, connection, a, b, project, color, connection.id === selectedId);
  }
  const ordered = scene.objects
    .map((object) => ({ object, point: project([object.x, object.y, object.z]) }))
    .sort((a, b) => a.point.depth - b.point.depth);
  const regions = ordered.map(({ object }) => drawObject(ctx, object, spatial, project, color));
  for (const { object, point } of ordered) {
    if (hasValues(object.kind)) {
      for (const { value, center } of getObjectCells(object)) {
        const projected = project(center);
        drawLabel(
          ctx,
          projected.x,
          projected.y,
          value,
          color,
          Math.min(16, object.size * 0.38) * projected.factor,
        );
      }
      const region = regions.find(({ id }) => id === object.id)!;
      drawLabel(ctx, point.x, region.top - 13, object.label, color, 13);
    } else if (object.label) {
      drawLabel(
        ctx,
        point.x,
        point.y,
        object.label,
        object.kind === "text"
          ? (variable) => (variable === "--foreground" ? object.color : color(variable))
          : color,
        Math.min(object.kind === "text" ? 42 : 16, object.size * 0.24) * point.factor,
      );
    }
  }
  const selection = regions.find(({ id }) => id === selectedId);
  if (selection) {
    const { left, right, top, bottom } = selection;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = color("--foreground");
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(left - 6, top - 6, right - left + 12, bottom - top + 12);
    ctx.setLineDash([]);
  }
  return regions;
}
