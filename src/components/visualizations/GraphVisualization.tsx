import { graphNodes } from "@/lib/visualizations/graph";
import { treeLevel } from "@/lib/visualizations/tree";
import type { GraphInput, GraphStep } from "@/lib/visualizations/types";

const WIDTH = 400;
const HEIGHT = 320;
const ORBIT_RADIUS = Math.min(WIDTH, HEIGHT) / 2 - 28;

function nodePositions(nodes: string[], treeSlots?: GraphInput["treeSlots"]) {
  const centerX = WIDTH / 2;
  const centerY = HEIGHT / 2;
  const positions = new Map<string, { x: number; y: number }>();
  if (treeSlots) {
    treeSlots.forEach((node, index) => {
      if (!node) return;
      const { level, fraction } = treeLevel(index);
      positions.set(node, { x: WIDTH * fraction, y: 42 + level * 74 });
    });
    return positions;
  }
  nodes.forEach((node, i) => {
    const angle = (2 * Math.PI * i) / nodes.length - Math.PI / 2;
    positions.set(node, {
      x: centerX + ORBIT_RADIUS * Math.cos(angle),
      y: centerY + ORBIT_RADIUS * Math.sin(angle),
    });
  });
  return positions;
}

export function GraphVisualization({
  input,
  step,
  spatial,
}: {
  input: GraphInput;
  step: GraphStep;
  spatial?: React.ReactNode;
}) {
  const nodes = graphNodes(input);
  const positions = nodePositions(nodes, input.treeSlots);
  const nodeRadius = Math.min(
    18,
    Math.floor(ORBIT_RADIUS * Math.sin(Math.PI / Math.max(2, nodes.length))) - 2,
  );
  const labelLimit = nodeRadius < 16 ? 3 : 4;
  const visited = new Set(step.visited);
  const frontier = new Set(step.frontier);
  const activeEdge = step.activeEdge;

  return (
    <div className="lesson-graphic-container space-y-3">
      {spatial || (
        <div className="visualization-stage overflow-hidden rounded-lg border border-border/70">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="h-auto w-full max-h-[46vh]"
            role="img"
            aria-label={`Graph traversal from ${input.start}. ${step.message}`}
          >
            {input.edges.map(([a, b], i) => {
              const from = positions.get(a);
              const to = positions.get(b);
              if (!from || !to) return null;
              const isActive =
                !!activeEdge &&
                ((activeEdge[0] === a && activeEdge[1] === b) ||
                  (activeEdge[0] === b && activeEdge[1] === a));
              return (
                <g key={`${a}-${b}-${i}`}>
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    className={isActive ? "stroke-primary" : "stroke-border"}
                    strokeWidth={isActive ? 3 : 1.5}
                  />
                  {isActive && (
                    <line
                      key={step.message}
                      x1={activeEdge?.[0] === a ? from.x : to.x}
                      y1={activeEdge?.[0] === a ? from.y : to.y}
                      x2={activeEdge?.[0] === a ? to.x : from.x}
                      y2={activeEdge?.[0] === a ? to.y : from.y}
                      pathLength={1}
                      strokeWidth={4}
                      strokeLinecap="round"
                      className="lesson-edge-flow stroke-warning"
                    />
                  )}
                </g>
              );
            })}
            {nodes.map((node) => {
              const pos = positions.get(node);
              if (!pos) return null;
              const isCurrent = step.current === node;
              const isVisited = visited.has(node);
              const isFrontier = frontier.has(node);
              const fill = isCurrent
                ? "fill-warning"
                : isVisited
                  ? "fill-primary"
                  : isFrontier
                    ? "fill-primary-soft"
                    : "fill-surface";
              const stroke = isFrontier ? "stroke-primary" : "stroke-border";
              const textColor = isCurrent
                ? "fill-slate-900 font-bold"
                : isVisited
                  ? "fill-primary-foreground font-semibold"
                  : "fill-foreground font-semibold";
              return (
                <g key={node}>
                  <title>{node}</title>
                  {(isCurrent || isFrontier) && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={nodeRadius + 4}
                      fill="none"
                      strokeDasharray={isCurrent ? undefined : "3 3"}
                      className={isCurrent ? "lesson-node-halo stroke-warning" : "stroke-primary"}
                    />
                  )}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={nodeRadius}
                    className={`${fill} ${stroke}`}
                    strokeWidth={isFrontier ? 2.5 : 1.5}
                  />
                  <text
                    x={pos.x}
                    y={pos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className={`text-xs ${textColor}`}
                  >
                    {node.length <= labelLimit ? node : `${node.slice(0, labelLimit - 1)}…`}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {!spatial && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <LegendItem className="bg-primary" label="Visited" />
          <LegendItem className="bg-warning" label="Current" />
          <LegendItem className="bg-primary-soft border border-primary" label="In frontier" />
          <LegendItem className="bg-surface border border-border" label="Unvisited" />
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <StatePanel title="Traversal order">
          <ChipList items={step.order} empty="Nothing visited yet." />
        </StatePanel>
        <StatePanel title={`${step.frontierLabel} (${step.frontier.length})`}>
          {step.frontier.length > 1 && (
            <p className="mb-1.5 text-xs text-muted-foreground">
              {step.frontierLabel === "Queue" ? "Next node on the left" : "Next node on the right"}
            </p>
          )}
          <ChipList items={step.frontier} empty={`${step.frontierLabel} is empty.`} />
        </StatePanel>
      </div>
    </div>
  );
}

function LegendItem({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-full ${className}`} />
      {label}
    </span>
  );
}

function StatePanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border/60 bg-surface-muted/50 p-2.5">
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      {children}
    </div>
  );
}

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">{empty}</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item, i) => (
        <span
          key={`${item}-${i}`}
          className="min-w-0 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs font-medium text-primary [overflow-wrap:anywhere]"
        >
          {item}
        </span>
      ))}
    </div>
  );
}
