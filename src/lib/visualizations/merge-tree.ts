import type { MergeSortFrame, SortingStep } from "./types";

export type MergeTreeNode = {
  range: MergeSortFrame["range"];
  depth: number;
  state: "waiting" | "active" | "complete";
};

function sameRange(a: MergeSortFrame["range"], b: MergeSortFrame["range"]) {
  return a[0] === b[0] && a[1] === b[1];
}

function rangeKey(range: MergeSortFrame["range"]) {
  return range.join(":");
}

export function mergeTreeAt(steps: readonly SortingStep[], index: number): MergeTreeNode[][] {
  const current = steps[index]?.merge;
  if (!current) return [];
  const completed = new Set<string>();
  const opened = new Map<string, number>();
  for (let i = 0; i <= index; i++) {
    const frame = steps[i]?.merge;
    if (!frame) continue;
    const id = rangeKey(frame.range);
    if (frame.phase === "split" && frame.middle !== undefined) opened.set(id, frame.middle);
    if (frame.phase === "single" || frame.phase === "write" || frame.phase === "done") {
      completed.add(id);
    }
  }

  const rows: MergeTreeNode[][] = [];
  function add(range: MergeSortFrame["range"], depth: number) {
    const id = rangeKey(range);
    const state = completed.has(id)
      ? "complete"
      : sameRange(current!.range, range)
        ? "active"
        : "waiting";
    (rows[depth] ??= []).push({ range, depth, state });
    const split = opened.get(id);
    if (split !== undefined) {
      add([range[0], split], depth + 1);
      add([split + 1, range[1]], depth + 1);
    }
  }

  const root = steps[0]?.merge?.range;
  if (root && root[0] <= root[1]) add(root, 0);
  return rows;
}
