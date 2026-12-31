import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Check, Flag, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  WEIGHTED_GRAPH_HEIGHT,
  WEIGHTED_GRAPH_WIDTH,
  distanceText,
  edgeKey,
  getWeightedEdgeLabels,
  nextDijkstraCandidates,
  pathTo,
  weightedGraphLayout,
} from "@/lib/visualizations/weighted-graph";
import type { DijkstraFrame } from "@/lib/visualizations/types";

export function DijkstraVisualization({
  frame,
  renderSpatial,
}: {
  frame: DijkstraFrame;
  renderSpatial?: (route: readonly string[]) => ReactNode;
}) {
  const [selectedTarget, setSelectedTarget] = useState<string>();
  const route = selectedTarget ? pathTo(frame, selectedTarget) : [];
  const candidates = nextDijkstraCandidates(frame);
  const edge = frame.edge;
  const settled = new Set(frame.settled);
  const phase = frame.phase;
  return (
    <div className="lesson-graphic-container min-w-0 space-y-3">
      {renderSpatial ? renderSpatial(route) : <WeightedMap frame={frame} route={route} />}
      {edge && (
        <section
          key={edge.from + ":" + edge.to}
          aria-label="Relaxation calculation"
          className="lesson-panel-enter rounded-xl border border-border bg-card p-3"
        >
          <p className="text-xs font-semibold text-muted-foreground">
            {edge.from} → {edge.to} · Compare the new route with the previous best
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-sm">
            <span className="rounded-md bg-surface-muted px-2 py-1">{edge.fromDistance}</span>
            <span aria-hidden="true">+</span>
            <span className="rounded-md bg-surface-muted px-2 py-1">{edge.weight}</span>
            <span aria-hidden="true">=</span>
            <strong className="rounded-md border border-primary/40 bg-primary/10 px-2 py-1">
              {edge.candidate}
            </strong>
            <span className="text-muted-foreground">vs. {distanceText(edge.previous)}</span>
            <span className="rounded-full border border-border px-2 py-1 font-sans text-xs font-semibold">
              {edge.improved ? "Distance improved" : "Previous distance kept"}
            </span>
          </div>
        </section>
      )}
      <section
        aria-label="Distances and route selection"
        className="space-y-2.5 rounded-xl border border-border bg-card p-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h3 className="text-sm font-semibold">Distances from {frame.graph.source}</h3>
          <p className="text-xs text-muted-foreground">Select a vertex to see its route.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {frame.graph.vertices.map((vertex) => {
            const distance = frame.distances[vertex];
            const isSettled = settled.has(vertex);
            const state = isSettled ? "Final" : distance == null ? "Unreached" : "Tentative";
            return (
              <Button
                key={vertex}
                type="button"
                variant={selectedTarget === vertex ? "secondary" : "outline"}
                aria-pressed={selectedTarget === vertex}
                aria-label={vertex + ", distance " + (distance ?? "unknown") + ", " + state}
                onClick={() => setSelectedTarget(selectedTarget === vertex ? undefined : vertex)}
                className={
                  "h-auto min-w-16 flex-col gap-0 px-2 py-1.5 " +
                  (frame.selected === vertex ? "border-warning" : "")
                }
              >
                <span className="flex items-baseline gap-1.5 font-mono">
                  <strong>{vertex}</strong>
                  <span>{distanceText(distance)}</span>
                </span>
                <span className="text-[10px] text-muted-foreground">{state}</span>
              </Button>
            );
          })}
        </div>
        {selectedTarget && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5 text-xs">
            <p className="flex items-center gap-1.5 font-semibold">
              <Route aria-hidden="true" className="size-4" />
              {settled.has(selectedTarget) ? "Shortest route" : "Best route so far"} to{" "}
              {selectedTarget}
            </p>
            {route.length ? (
              <p className="mt-1 font-mono">
                {route.join(" → ")} · Total {distanceText(frame.distances[selectedTarget])}
              </p>
            ) : (
              <p className="mt-1 text-muted-foreground">
                {phase === "done" ? "Unreachable from the source." : "No route has been found yet."}
              </p>
            )}
          </div>
        )}
      </section>
      <section
        aria-label="Vertices waiting to be settled"
        className="space-y-2 rounded-xl border border-border bg-card p-3"
      >
        <h3 className="text-sm font-semibold">Candidates by distance</h3>
        {candidates.length ? (
          <ol className="flex flex-wrap gap-1.5">
            {candidates.map(({ vertex, distance }, index) => (
              <li
                key={vertex}
                className={
                  "flex gap-1.5 rounded-md border px-2 py-1 text-xs " +
                  (index === 0 ? "border-primary/35 bg-primary/10" : "border-border")
                }
              >
                <b className="font-mono">{vertex}</b>
                <span className="font-mono">{distance}</span>
                {index === 0 && <span>Next minimum</span>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-muted-foreground">
            No reachable unsettled vertices are waiting.
          </p>
        )}
      </section>
    </div>
  );
}

function WeightedMap({ frame, route }: { frame: DijkstraFrame; route: readonly string[] }) {
  const { graph, edge } = frame;
  const positions = useMemo(() => weightedGraphLayout(graph), [graph]);
  const labels = useMemo(() => getWeightedEdgeLabels(graph, positions), [graph, positions]);
  const settled = new Set(frame.settled);
  const path = new Set(route.slice(1).map((vertex, i) => edgeKey(route[i], vertex)));
  const routeVertices = new Set(route);

  return (
    <figure className="visualization-stage overflow-hidden rounded-xl border border-border/70 p-2 sm:p-3">
      <svg
        className="mx-auto block h-auto w-full max-w-[38rem]"
        viewBox={"0 0 " + WEIGHTED_GRAPH_WIDTH + " " + WEIGHTED_GRAPH_HEIGHT}
        role="img"
        aria-label={
          "Weighted graph from " +
          graph.source +
          (edge ? ". Checking " + edge.from + " to " + edge.to : "")
        }
      >
        {graph.edges.map(([from, to]) => {
          const a = positions.get(from)!;
          const b = positions.get(to)!;
          const key = edgeKey(from, to);
          const active = edge && key === edgeKey(edge.from, edge.to);
          const onRoute = path.has(key);
          const line = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
          return (
            <g key={key}>
              <line
                {...line}
                className={
                  active
                    ? "stroke-warning"
                    : onRoute
                      ? "stroke-primary"
                      : "stroke-muted-foreground/45"
                }
                strokeWidth={active || onRoute ? 3 : 1.5}
                strokeDasharray={onRoute && !active ? "6 4" : undefined}
              />
              {active && (
                <line
                  key={edge.from + ":" + edge.to}
                  {...(edge.from === from ? line : { x1: b.x, y1: b.y, x2: a.x, y2: a.y })}
                  pathLength="1"
                  strokeWidth="5"
                  strokeLinecap="round"
                  className="lesson-edge-flow stroke-warning"
                />
              )}
            </g>
          );
        })}
        {labels.map(({ x, y, from, to, weight }) => (
          <g key={edgeKey(from, to)}>
            <rect
              x={x - 16}
              y={y - 10}
              width="32"
              height="20"
              rx="6"
              className="fill-card stroke-border"
            />
            <text
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-foreground font-mono text-[14px]"
            >
              {weight}
            </text>
          </g>
        ))}
        {graph.vertices.map((vertex) => {
          const { x, y } = positions.get(vertex)!;
          const isCurrent = frame.selected === vertex;
          const isChecking = edge?.to === vertex;
          const isSettled = settled.has(vertex);
          const distance = frame.distances[vertex];
          return (
            <g key={vertex} transform={"translate(" + x + " " + y + ")"}>
              <title>{vertex + ", distance " + distanceText(distance)}</title>
              {routeVertices.has(vertex) && (
                <circle
                  r="28"
                  fill="none"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  className="stroke-primary"
                />
              )}
              {(isCurrent || isChecking) && (
                <circle
                  key={Number(isCurrent)}
                  r="25"
                  fill="none"
                  className="lesson-node-halo stroke-warning"
                />
              )}
              <circle
                r="20"
                strokeWidth="2"
                className={
                  isCurrent || isChecking
                    ? "fill-warning/20 stroke-warning"
                    : isSettled
                      ? "fill-success/15 stroke-success"
                      : "fill-card stroke-border"
                }
              />
              <text
                y="-2"
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-foreground text-[18px] font-bold"
              >
                {vertex}
              </text>
              <text
                x="0"
                y="35"
                textAnchor="middle"
                className="fill-foreground stroke-card font-mono text-[15px] font-bold"
                strokeWidth="5"
                paintOrder="stroke"
              >
                {distanceText(distance)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Flag aria-hidden="true" className="size-3.5 text-warning" /> Current vertex
        </span>
        <span className="inline-flex items-center gap-1">
          <ArrowRight aria-hidden="true" className="size-3.5 text-warning" /> Edge being checked
        </span>
        <span className="inline-flex items-center gap-1">
          <Check aria-hidden="true" className="size-3.5 text-success" /> Settled distance
        </span>
      </figcaption>
    </figure>
  );
}
