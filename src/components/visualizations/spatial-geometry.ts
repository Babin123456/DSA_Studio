import type { SceneCamera } from "@/lib/visualizations/camera";

export type Point = [x: number, y: number, z: number];

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  factor: number;
}

export type Projection = (point: Point) => ProjectedPoint;
export type SceneColor = (variable: string) => string;

export function createSpatialProjection(
  { yaw, pitch, zoom }: SceneCamera,
  width: number,
  height: number,
): Projection {
  const turn = (yaw * Math.PI) / 180;
  const tilt = (pitch * Math.PI) / 180;
  const cosTurn = Math.cos(turn),
    sinTurn = Math.sin(turn);
  const cosTilt = Math.cos(tilt),
    sinTilt = Math.sin(tilt);
  return ([x, y, z]: Point) => {
    const horizontal = x * cosTurn - z * sinTurn;
    const rotatedDepth = x * sinTurn + z * cosTurn;
    const vertical = y * cosTilt - rotatedDepth * sinTilt;
    const depth = y * sinTilt + rotatedDepth * cosTilt;
    const factor = (950 / (950 - depth)) * (zoom / 100);
    return { x: width / 2 + horizontal * factor, y: height / 2 - vertical * factor, depth, factor };
  };
}

export function shade(color: string, percent: number, background: string) {
  return `color-mix(in srgb, ${color} ${percent}%, ${background})`;
}

export interface Box {
  center: Point;
  size: Point;
  fill: string;
}

const boxFaces = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 2, 6, 7],
  [0, 3, 7, 4],
  [1, 2, 6, 5],
];

export function drawBoxes(
  ctx: CanvasRenderingContext2D,
  project: Projection,
  boxes: Box[],
  color: SceneColor,
) {
  const faces = boxes
    .flatMap(({ center: [x, y, z], size: [w, h, d], fill }) => {
      const left = x - w / 2,
        right = x + w / 2;
      const base = y - h / 2,
        top = y + h / 2;
      const back = z - d / 2,
        front = z + d / 2;
      const vertices: Point[] = [
        [left, base, back],
        [right, base, back],
        [right, top, back],
        [left, top, back],
        [left, base, front],
        [right, base, front],
        [right, top, front],
        [left, top, front],
      ];
      const points = vertices.map(project);
      const light = shade(fill, 70, color("--foreground"));
      const dark = shade(fill, 63, color("--background"));
      const palette = [dark, fill, dark, light, dark, fill];

      return boxFaces.map((face, index) => {
        const pointsOnFace = face.map((vertex) => points[vertex]);
        return {
          points: pointsOnFace,
          depth: pointsOnFace.reduce((sum, point) => sum + point.depth, 0) / pointsOnFace.length,
          fill: palette[index],
        };
      });
    })
    .sort((a, b) => a.depth - b.depth);

  ctx.lineJoin = "round";
  ctx.lineWidth = 1;
  ctx.strokeStyle = shade(color("--foreground"), 28, color("--border"));
  for (const {
    points: [first, ...rest],
    fill,
  } of faces) {
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (const p of rest) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  }
}

export function drawLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: SceneColor,
  size = 18,
) {
  ctx.font = `650 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = color("--background");
  ctx.strokeText(label, x, y);
  ctx.fillStyle = color("--foreground");
  ctx.fillText(label, x, y);
}
