import type { GraphStep, SortingStep, TraceStep } from "./types";
import { distanceText } from "./weighted-graph";

export type PlaybackStep = GraphStep | SortingStep | TraceStep;

export function sliceSummary(step: PlaybackStep): string | undefined {
  if ("dijkstra" in step && step.dijkstra) {
    const { graph, distances } = step.dijkstra;
    return graph.vertices
      .map((vertex) => vertex + ": " + distanceText(distances[vertex]))
      .join(" · ");
  }
  if ("array" in step) {
    if (step.search) {
      const { left, right, mid, found } = step.search;
      if (found) return "Match at index " + mid;
      if (left > right) return "Empty range";
      return "Indices " + left + "–" + right + (mid === null ? "" : " · Midpoint " + mid);
    }
    if (step.mergeOutput?.length) return "Temporary output [" + step.mergeOutput.join(", ") + "]";
    return "[" + step.array.join(", ") + "]";
  }
  if ("frontier" in step) {
    return step.frontierLabel + ": " + (step.frontier.join(" → ") || "empty");
  }
  return;
}

export function sliceChanges(before: PlaybackStep, now: PlaybackStep): string[] {
  if ("dijkstra" in before && before.dijkstra && "dijkstra" in now && now.dijkstra) {
    const a = before.dijkstra;
    const b = now.dijkstra;
    return b.graph.vertices.flatMap((v) => {
      const distance = a.distances[v];
      const next = b.distances[v];
      const changes: string[] = [];
      if (distance !== next)
        changes.push(v + " distance " + distanceText(distance) + " → " + distanceText(next));
      if (a.settled.includes(v) !== b.settled.includes(v))
        changes.push(v + (b.settled.includes(v) ? " settled" : " unsettled"));
      return changes;
    });
  }
  if ("array" in before && "array" in now) {
    if (before.search && now.search) {
      const difference =
        Math.max(0, now.search.right - now.search.left + 1) -
        Math.max(0, before.search.right - before.search.left + 1);
      if (difference < 0) return [Math.abs(difference) + " fewer candidates"];
      if (difference > 0) return [difference + " more candidates"];
      if (now.search.found !== before.search.found)
        return [now.search.found ? "Match found" : "Match cleared"];
    }
    const changed = now.array.flatMap((value, i) =>
      before.array[i] === value
        ? []
        : ["Index " + i + ": " + String(before.array[i] ?? "empty") + " → " + value],
    );
    if (before.array.length > now.array.length) {
      changed.push(before.array.length - now.array.length + " fewer values");
    }
    if (changed.length) return changed;
    if (now.mergeOutput?.length !== before.mergeOutput?.length && now.mergeOutput?.length) {
      return ["Temporary output now has " + now.mergeOutput.length + " values"];
    }
    return [];
  }
  if ("frontier" in before && "frontier" in now) {
    const newlyVisited = now.visited.filter((v) => !before.visited.includes(v));
    const added = now.frontier.filter((v) => !before.frontier.includes(v));
    const removed = before.frontier.filter((v) => !now.frontier.includes(v));
    return [
      ...(newlyVisited.length ? ["Visited " + newlyVisited.join(", ")] : []),
      ...(added.length ? ["Added " + added.join(", ")] : []),
      ...(removed.length ? ["Removed " + removed.join(", ")] : []),
    ];
  }
  if ("lanes" in before && "lanes" in now) {
    return now.lanes.flatMap(({ label, cells }) => {
      const old = before.lanes.find((lane) => lane.label === label)?.cells ?? [];
      const differences =
        cells.filter(
          (cell, index) => old[index]?.value !== cell.value || old[index]?.tone !== cell.tone,
        ).length + Math.max(0, old.length - cells.length);
      return differences
        ? [label + ": " + differences + (differences === 1 ? " cell changed" : " cells changed")]
        : [];
    });
  }
  return [];
}

export function stepMilestone(step: PlaybackStep): string | undefined {
  if ("dijkstra" in step && step.dijkstra) {
    const { phase, edge, selected } = step.dijkstra;
    if (phase === "settle") return "Settle " + selected;
    if (edge?.improved) return "Improve " + edge.to;
  }
  if ("array" in step) {
    if (step.merge?.phase === "split") return "Split " + step.merge.range.join("–");
    if (step.merge?.phase === "write") return "Write " + step.merge.range.join("–");
    if (step.search?.found) return "Match";
    if (step.lesson && step.search?.mid === null) return step.lesson.title;
    if (step.swapped) return "Swap";
  }
  return undefined;
}
