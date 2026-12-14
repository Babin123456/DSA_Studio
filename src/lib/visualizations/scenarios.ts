import type { VisualizationDefinition } from "./types.ts";

type Scenario = readonly [label: string, input: string, lookFor?: string];

const scenarios: Readonly<Record<string, readonly Scenario[]>> = {
  bfs: [
    ["Cycle", "A-B, B-C, C-A, C-D"],
    ["Disconnected", "A-B, B-C, D-E"],
  ],
  dfs: [
    ["Cycle", "A-B, B-C, C-A, C-D"],
    ["Disconnected", "A-B, B-C, D-E"],
  ],
  "tree-inorder": [["Sparse tree", "A, B, C, -, D, -, E"]],
  "tree-preorder": [["Sparse tree", "A, B, C, -, D, -, E"]],
  "tree-postorder": [["Sparse tree", "A, B, C, -, D, -, E"]],
  "binary-search": [
    ["Target found", "4 | -3, 0, 4, 8, 12"],
    ["Target missing", "5 | -3, 0, 4, 8, 12"],
    [
      "Duplicate values",
      "4 | 1, 4, 4, 4, 4, 4, 9",
      "Several 4s exist, but the search stops at the first midpoint match (index 3), not the first 4.",
    ],
  ],
  "next-greater": [
    ["Descending", "8, 6, 4, 2"],
    ["Repeated values", "4, 4, 2, 6, 6, 9"],
  ],
  "two-pointer-sum": [
    ["Matching pair", "8 | -2, 1, 3, 5, 9"],
    ["No pair", "12 | -2, 1, 3, 5, 9"],
  ],
  "house-robber": [
    ["One house", "8"],
    ["Skip larger neighbor", "4, 9, 4, 1, 8"],
  ],
  "growth-rates": [
    ["Small input", "2"],
    ["Larger input", "12"],
  ],
  "euclidean-gcd": [
    ["Coprime", "35, 12"],
    ["One zero", "72, 0"],
  ],
  "maximum-subarray": [
    ["All negative", "-8, -3, -6, -2, -5"],
    ["Mixed signs", "4, -1, 2, -7, 5, 1"],
  ],
  "run-length-encoding": [
    ["Repeat runs", "aaaabbbcccc"],
    ["No repeats", "abcdef"],
  ],
  "hash-chains": [
    ["Collisions", "1, 6, 11, 16"],
    ["Distinct buckets", "0, 1, 2, 3, 4"],
  ],
  "fixed-window-sum": [
    ["Mixed signs", "2 | -4, 3, -1, 7, -2"],
    ["Whole array", "4 | 2, 1, 5, 1"],
  ],
  "prefix-range-sum": [
    ["Single element", "3, -1, 4, 2, 5 | 2, 2"],
    ["Full range", "3, -1, 4, 2, 5 | 0, 4"],
  ],
  "reverse-linked-list": [
    ["Single node", "7"],
    ["Six nodes", "8, 2, 5, 9, 1, 3"],
  ],
  "factorial-stack": [
    ["Base case", "0"],
    ["Deep stack", "8"],
  ],
  "min-heap-insert": [
    ["Descending input", "9, 8, 7, 6, 5"],
    ["Ascending input", "1, 2, 3, 4, 5"],
  ],
  "interval-scheduling": [
    ["All overlap", "0:6, 1:5, 2:4"],
    ["Back to back", "0:2, 2:4, 4:6"],
  ],
  "trie-lookup": [
    ["Shared prefix", "cat, car, cart, dog | car"],
    ["Missing word", "cat, car, cart, dog | cab"],
  ],
  "count-set-bits": [
    ["Zero", "0"],
    ["All bits set", "63"],
  ],
  "spiral-matrix": [
    ["Single row", "1, 2, 3, 4"],
    ["Square", "1, 2, 3; 4, 5, 6; 7, 8, 9"],
  ],
  "kmp-prefix-table": [
    ["Repeated letters", "aaaaa"],
    ["Prefix fallback", "aabaaab"],
  ],
  "fenwick-prefix-query": [
    ["First element", "3, 1, 4, 2, 5, 9 | 1"],
    ["Full prefix", "3, 1, 4, 2, 5, 9 | 6"],
  ],
  "dijkstra-shortest-path": [["Later relaxation", "A-B:8, A-C:2, C-B:1, B-D:2, C-D:9 | A"]],
  "unweighted-shortest-path": [
    ["Cycle", "A-B, B-C, C-A, C-D"],
    ["Disconnected", "A-B, B-C, D-E"],
  ],
};

const sortingScenarios: readonly Scenario[] = [
  ["Already sorted", "-3, 0, 2, 4, 7"],
  ["Descending", "7, 4, 2, 0, -3"],
  ["Repeated values", "4, 2, 4, -1, 2"],
];

export function getVisualizationScenarios(definition: VisualizationDefinition) {
  return definition.kind === "sorting" ? sortingScenarios : (scenarios[definition.id] ?? []);
}
