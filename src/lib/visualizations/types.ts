export interface GraphInput {
  start: string;
  edges: Array<[string, string]>;
  treeSlots?: (string | null)[];
}

export interface GraphStep {
  visited: string[];
  frontier: string[];
  order: string[];
  current: string | null;
  activeEdge: [string, string] | null;
  frontierLabel: "Queue" | "Stack";
  message: string;
}

export interface SortingInput {
  values: number[];
  target?: number;
}

/** Cumulative work performed up to and including the current step. */
export interface SortingStepMetrics {
  /** Element-to-element comparisons made so far. */
  comparisons: number;
  /** Array element assignments made so far; a swap counts as two. */
  writes: number;
}

export interface SortingStep {
  array: number[];
  comparing: [number, number] | null;
  swapped: boolean;
  sortedIndices: number[];
  mergeOutput?: number[];
  merge?: MergeSortFrame;
  metrics?: SortingStepMetrics;
  search?: { left: number; right: number; mid: number | null; target: number; found: boolean };
  pointers?: { left: number; right: number; target: number; sum: number | null; found: boolean };
  dynamic?: { current: number | null; best: number[]; take?: number; skip?: number };
  monotonic?: { current: number | null; stack: number[]; next: Array<number | null> };
  lesson?: { title: string; line: number; comparisons: number };
  message: string;
}

export interface MergeSortFrame {
  phase: "start" | "split" | "single" | "merge" | "take" | "write" | "done";
  range: readonly [number, number];
  depth: number;
  middle?: number;
  leftRun?: readonly number[];
  rightRun?: readonly number[];
  leftCursor?: number;
  rightCursor?: number;
  taken?: { side: "left" | "right"; index: number };
}

export interface WeightedGraph {
  source: string;
  vertices: readonly string[];
  edges: readonly (readonly [from: string, to: string, weight: number])[];
}

export interface DijkstraFrame {
  graph: WeightedGraph;
  phase: "start" | "settle" | "check" | "done";
  distances: Readonly<Partial<Record<string, number | null>>>;
  predecessors: Readonly<Partial<Record<string, string>>>;
  settled: readonly string[];
  selected?: string;
  edge?: {
    from: string;
    to: string;
    weight: number;
    fromDistance: number;
    previous: number | null;
    candidate: number;
    improved: boolean;
  };
}

export type ParseResult<T> = { ok: true; input: T } | { ok: false; error: string };

export interface ComplexityInfo {
  timeBest: string;
  timeAverage: string;
  timeWorst: string;
  space: string;
  notes?: string;
}

export interface LearningResource {
  title: string;
  url: string;
  source: string;
  description?: string;
}

export interface ExampleWalkthrough {
  title: string;
  description: string;
  steps: string[];
}

export interface VisualizationTheory {
  overview: string;
  principles: string[];
  workingProcess: string[];
  pseudocode: string;
  exampleWalkthrough: ExampleWalkthrough;
  complexity: ComplexityInfo;
  resources: LearningResource[];
}

interface VisualizationBase {
  id: string;
  topicSlug: string;
  name: string;
  algorithm: string;
  description: string;
  inputHint: string;
  defaultValueText: string;
  theory: VisualizationTheory;
}

export type GraphVisualizationDefinition = VisualizationBase & {
  kind: "graph";
  defaultInput: GraphInput;
  parseInput: (raw: string) => ParseResult<GraphInput>;
  generateSteps: (input: GraphInput) => GraphStep[];
};

export type SortingVisualizationDefinition = VisualizationBase & {
  kind: "sorting" | "search" | "stack" | "dynamic";
  defaultInput: SortingInput;
  parseInput: (raw: string) => ParseResult<SortingInput>;
  generateSteps: (input: SortingInput) => SortingStep[];
};

export interface TraceCell {
  value: string | number;
  caption?: string;
  tone?: "active" | "complete" | "muted";
}

export interface TraceLane {
  label: string;
  cells: TraceCell[];
  spatial?: "matrix-row" | "chain" | "heap" | "stack";
}

export interface TraceStep {
  title: string;
  message: string;
  dijkstra?: DijkstraFrame;
  line: number;
  lanes: TraceLane[];
  facts?: { label: string; value: string | number }[];
  chart?: { label: string; value: number }[];
}

export interface TraceInput {
  steps: TraceStep[];
}

export type TraceVisualizationDefinition = VisualizationBase & {
  kind: "trace";
  defaultInput: TraceInput;
  parseInput: (raw: string) => ParseResult<TraceInput>;
  generateSteps: (input: TraceInput) => TraceStep[];
};

export type VisualizationDefinition =
  GraphVisualizationDefinition | SortingVisualizationDefinition | TraceVisualizationDefinition;
