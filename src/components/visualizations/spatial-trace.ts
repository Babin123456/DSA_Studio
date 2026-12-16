import type { ScenePieces } from "./spatial-pieces";
import type { TraceCell, TraceStep } from "@/lib/visualizations/types";
import { treeLevel } from "@/lib/visualizations/tree";
import {
  drawBoxes,
  drawLabel,
  shade,
  type Box,
  type Point,
  type Projection,
  type SceneColor,
} from "./spatial-geometry";

type CellModel = {
  kind: "cells" | "chain" | "heap" | "matrix" | "stack";
  label: string;
  cells: TraceCell[];
  columns?: number;
};
export type TraceModel =
  | CellModel
  | { kind: "chart"; label: string; values: NonNullable<TraceStep["chart"]>; scale: number };

export const traceColors = {
  active: "--warning",
  complete: "--success",
  muted: "--muted-foreground",
  idle: "--spatial-pending",
} as const;

export function traceModels(step: TraceStep, scale: number): TraceModel[] {
  const rows = step.lanes.filter(({ spatial }) => spatial === "matrix-row");
  const models: TraceModel[] = step.lanes
    .filter(({ spatial }) => spatial !== "matrix-row")
    .map(({ label, cells, spatial }) => ({
      kind: spatial === "chain" || spatial === "heap" || spatial === "stack" ? spatial : "cells",
      label,
      cells,
    }));

  if (rows.length > 0) {
    models.unshift({
      kind: "matrix",
      label: "Matrix",
      cells: rows.flatMap((row, rowIndex) =>
        row.cells.map((cell, column) => ({
          ...cell,
          caption: `row ${rowIndex}, column ${column}`,
        })),
      ),
      columns: rows[0].cells.length,
    });
  }

  if (step.chart) {
    models.unshift({
      kind: "chart",
      label: "Operation counts on a fixed scale",
      values: step.chart,
      scale,
    });
  }
  return models;
}

function line(ctx: CanvasRenderingContext2D, p: ReturnType<Projection>, q: ReturnType<Projection>) {
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(q.x, q.y);
  ctx.stroke();
}

function modelLabel(value: string | number) {
  const text = String(value);
  return text.length > 12 ? text.slice(0, 11) + "…" : text;
}

function cellLayout(model: CellModel): { position: Point; width: number; depth: number }[] {
  const columns = model.columns ?? Math.min(7, Math.max(1, model.cells.length));
  const rows = Math.ceil(model.cells.length / columns);
  return model.cells.map((_, index) => {
    if (model.kind === "heap") {
      const { level, fraction } = treeLevel(index);
      return {
        position: [(fraction - 0.5) * 470, 76 - level * 46, (level - 1) * 22],
        width: 41,
        depth: 24,
      };
    }
    const column = index % columns;
    const row = Math.floor(index / columns);
    if (model.kind === "stack") {
      return {
        position: [0, (index - (model.cells.length - 1) / 2) * 26, 0],
        width: 102,
        depth: 54,
      };
    }
    if (model.kind === "matrix") {
      return {
        position: [(column - (columns - 1) / 2) * 95, -22, (row - (rows - 1) / 2) * 79],
        width: 80,
        depth: 66,
      };
    }
    const spacing = Math.min(106, 530 / columns);
    const inRow = Math.min(columns, model.cells.length - row * columns);
    const chained = model.kind === "chain";
    const screenColumn = chained && row % 2 === 1 ? columns - 1 - column : column;
    const rowWidth = chained ? columns : inRow;
    return {
      position: [(screenColumn - (rowWidth - 1) / 2) * spacing, (rows - 1) * 32 - row * 64, 0],
      width: spacing * (model.kind === "chain" ? 0.58 : 0.83),
      depth: 31,
    };
  });
}

export function tracePieceId(label: string, index: number) {
  return "trace:" + label + ":" + index;
}

export function drawTraceModel(
  ctx: CanvasRenderingContext2D,
  project: Projection,
  model: TraceModel,
  color: SceneColor,
  pieces: ScenePieces,
) {
  const key = (index: number) => tracePieceId(model.label, index);
  if (model.kind === "chart") {
    const baseline = -63;
    const bars = model.values.map(({ value, label }, index) => {
      const x = (index - (model.values.length - 1) / 2) * 116;
      const height = Math.max(2, (value / model.scale) * 133);
      const box: Box = {
        center: [x, baseline + height / 2, 0],
        size: [64, height, 50],
        fill: color(label === "Quadratic" ? "--warning" : "--primary"),
      };
      const id = key(index);
      return { box: pieces.box(id, box, project), label, value, x, height, id };
    });
    drawBoxes(
      ctx,
      project,
      bars.map(({ box }) => box),
      color,
    );
    for (const { x, height, value, label, id } of bars) {
      const barTop = pieces.shift(id, project([x, baseline + height, 0]));
      const floor = pieces.shift(id, project([x, baseline, 28]));
      drawLabel(ctx, barTop.x, barTop.y - 14, String(value), color);
      drawLabel(ctx, floor.x, floor.y + 20, label, color, 15);
    }
    return;
  }

  const geometry = cellLayout(model);
  ctx.strokeStyle = color("--primary");
  ctx.lineWidth = 2;
  for (const [index, cell] of geometry.entries()) {
    if (model.kind === "heap" && index > 0) {
      const parent = Math.floor((index - 1) / 2);
      line(
        ctx,
        pieces.shift(key(parent), project(geometry[parent].position)),
        pieces.shift(key(index), project(cell.position)),
      );
    }
    if (model.kind === "chain" && index > 0) {
      const previous = geometry[index - 1];
      const [x, y, z] = previous.position;
      const [nextX, nextY] = cell.position;
      const direction = Math.sign(nextX - x);
      const wraps = nextY !== y;
      const start = pieces.shift(
        key(index - 1),
        project([x + (direction * previous.width) / 2, y + (wraps ? 0 : 9), z]),
      );
      const end = pieces.shift(
        key(index),
        project([nextX - (direction * cell.width) / 2, nextY + (wraps ? 20 : 9), z]),
      );
      line(ctx, start, end);
      const angle = Math.atan2(end.y - start.y, end.x - start.x);
      for (const side of [-1, 1]) {
        line(ctx, end, {
          ...end,
          x: end.x - Math.cos(angle + side * 0.48) * 9,
          y: end.y - Math.sin(angle + side * 0.48) * 9,
        });
      }
    }
  }

  const models = geometry.map(({ position, width, depth }, index) => {
    const cell = model.cells[index];
    const height = cell.tone === "active" ? 29 : 16;
    const fill = color(traceColors[cell.tone ?? "idle"]);
    const [x, y, z] = position;
    const box: Box = {
      center: [x, y + height / 2, z],
      size: [width, height, depth],
      fill: cell.tone ? fill : shade(fill, 58, color("--surface")),
    };
    return {
      box: pieces.box(key(index), box, project),
      cell,
      label: pieces.shift(
        key(index),
        project([x, y + height, z + (model.kind === "stack" ? depth / 2 : 0)]),
      ),
    };
  });
  drawBoxes(
    ctx,
    project,
    models.map(({ box }) => box),
    color,
  );
  for (const { cell, label } of models.sort((a, b) => a.label.depth - b.label.depth)) {
    const value = modelLabel(cell.value);
    drawLabel(ctx, label.x, label.y - 9, value, color, value.length > 6 ? 13 : 18);
  }
}
