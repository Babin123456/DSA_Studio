import type { Box, Point, ProjectedPoint, Projection } from "./spatial-geometry";

export type Offset = { x: number; y: number };

export type PieceTarget = {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  depth: number;
};

export const noOffset: Offset = { x: 0, y: 0 };

export function locatePiece(targets: readonly PieceTarget[], point: Offset) {
  return targets.reduce<PieceTarget | undefined>((nearest, target) => {
    const inside =
      point.x >= target.left - 4 &&
      point.x <= target.right + 4 &&
      point.y >= target.top - 5 &&
      point.y <= target.bottom + 5;
    return inside && (!nearest || nearest.depth < target.depth) ? target : nearest;
  }, undefined);
}

export function constrainOffset(
  offset: Offset,
  target: PieceTarget,
  current: Offset,
  width: number,
  height: number,
): Offset {
  const centerX = (target.left + target.right) / 2 - current.x;
  const centerY = (target.top + target.bottom) / 2 - current.y;
  return {
    x: Math.max(22 - centerX, Math.min(width - 22 - centerX, offset.x)),
    y: Math.max(22 - centerY, Math.min(height - 22 - centerY, offset.y)),
  };
}

export function pairScenePieces(offsets: ReadonlyMap<string, Offset>) {
  const targets: PieceTarget[] = [];
  function shift(id: string, point: ProjectedPoint): ProjectedPoint {
    const offset = offsets.get(id);
    return offset ? { ...point, x: point.x + offset.x, y: point.y + offset.y } : point;
  }
  return {
    targets,
    shift,
    circle(id: string, point: ProjectedPoint, radius: number) {
      targets.push({
        id,
        left: point.x - radius,
        right: point.x + radius,
        top: point.y - radius,
        bottom: point.y + radius,
        depth: point.depth,
      });
    },
    box(id: string, box: Box, project: Projection): Box {
      const [x, y, z] = box.center;
      const [w, h, d] = box.size;
      const corners = [-1, 1].flatMap((dx) =>
        [-1, 1].flatMap((dy) =>
          [-1, 1].map((dz) => {
            const point: Point = [x + (dx * w) / 2, y + (dy * h) / 2, z + (dz * d) / 2];
            return shift(id, project(point));
          }),
        ),
      );
      const center = project(box.center);
      targets.push({
        id,
        left: Math.min(...corners.map(({ x: px }) => px)),
        right: Math.max(...corners.map(({ x: px }) => px)),
        top: Math.min(...corners.map(({ y: py }) => py)),
        bottom: Math.max(...corners.map(({ y: py }) => py)),
        depth: center.depth,
      });
      return { ...box, screenOffset: offsets.get(id) };
    },
  };
}

export type ScenePieces = ReturnType<typeof pairScenePieces>;
