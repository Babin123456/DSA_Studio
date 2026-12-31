import type { DijkstraFrame, WeightedGraph } from "./types";

export const WEIGHTED_GRAPH_WIDTH = 560;
export const WEIGHTED_GRAPH_HEIGHT = 380;

export type GraphPoint = { x: number; y: number };

export function weightedGraphLayout(graph: WeightedGraph): ReadonlyMap<string, GraphPoint> {
  const others = graph.vertices.filter((vertex) => vertex !== graph.source);
  const ordered = [graph.source, ...others];
  return new Map(
    ordered.map((vertex, index) => {
      const angle = (2 * Math.PI * index) / ordered.length - Math.PI / 2;
      return [vertex, { x: 280 + Math.cos(angle) * 219, y: 190 + Math.sin(angle) * 132 }];
    }),
  );
}

export function edgeKey(from: string, to: string) {
  return from < to ? from + ":" + to : to + ":" + from;
}

export function distanceText(distance: number | null | undefined) {
  return distance == null ? "∞" : String(distance);
}

export function pathTo(frame: DijkstraFrame, target: string): string[] {
  if (frame.distances[target] == null) return [];
  const route: string[] = [];
  const seen = new Set<string>();
  let vertex: string | undefined = target;
  while (vertex && !seen.has(vertex)) {
    route.push(vertex);
    if (vertex === frame.graph.source) return route.reverse();
    seen.add(vertex);
    vertex = frame.predecessors[vertex];
  }
  return [];
}

export function nextDijkstraCandidates(frame: DijkstraFrame) {
  const settled = new Set(frame.settled);
  return frame.graph.vertices
    .flatMap((vertex) => {
      const distance = frame.distances[vertex];
      return distance == null || settled.has(vertex) ? [] : [{ vertex, distance }];
    })
    .sort(
      (left, right) => left.distance - right.distance || left.vertex.localeCompare(right.vertex),
    );
}

export function getWeightedEdgeLabels(
  graph: WeightedGraph,
  positions: ReadonlyMap<string, GraphPoint>,
  avoid: (point: GraphPoint) => boolean = () => false,
) {
  const used: GraphPoint[] = [];
  const vertices = [...positions.values()];
  return graph.edges.map(([from, to, weight], index) => {
    const start = positions.get(from)!;
    const end = positions.get(to)!;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    const attempts = [0.5, 0.38, 0.62, 0.28, 0.72].flatMap((fraction) =>
      [index % 2 === 0 ? -11 : 11, index % 2 === 0 ? 11 : -11].map((offset) => ({
        x: start.x + dx * fraction - (dy / length) * offset,
        y: start.y + dy * fraction + (dx / length) * offset,
      })),
    );
    const point =
      attempts.find(
        (trial) =>
          !avoid(trial) &&
          vertices.every((vertex) => Math.hypot(vertex.x - trial.x, vertex.y - trial.y) >= 31) &&
          used.every(
            (label) => Math.abs(label.x - trial.x) > 32 || Math.abs(label.y - trial.y) > 19,
          ),
      ) ?? attempts[0];
    used.push(point);
    return { ...point, from, to, weight };
  });
}
