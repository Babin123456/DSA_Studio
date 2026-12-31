import { sliceSummary, type PlaybackStep } from "@/lib/visualizations/time-slices";

export function describeStep(step: PlaybackStep) {
  const details = [step.message];
  if ("array" in step) {
    if (step.comparing) details.push("Indices " + step.comparing.join(" and "));
    if (step.pointers) details.push("Pointers " + step.pointers.left + " and " + step.pointers.right);
    const current = step.dynamic?.current ?? step.monotonic?.current;
    if (current != null) details.push("Active index " + current);
    if (step.merge) details.push("Range " + step.merge.range.join(" to "));
    if (step.search || step.mergeOutput?.length) details.push(sliceSummary(step) ?? "");
    if (step.lesson) details.push("Pseudocode line " + step.lesson.line);
  } else if ("frontier" in step) {
    if (step.current) details.push("Current node " + step.current);
    if (step.activeEdge) details.push("Edge " + step.activeEdge.join(" to "));
    details.push(sliceSummary(step) ?? "");
  } else {
    if (step.line > 0) details.push("Pseudocode line " + step.line);
    for (const lane of step.lanes) {
      const active = lane.cells.flatMap((cell, i) =>
        cell.tone === "active" ? [(cell.caption || "index " + i) + ": " + cell.value] : [],
      );
      if (active.length) details.push(lane.label + " " + active.join(", "));
    }
    for (const fact of step.facts ?? []) details.push(fact.label + " " + fact.value);
    if (step.dijkstra) details.push(sliceSummary(step) ?? "");
  }
  return details.filter(Boolean).map((text) => text.replace(/\.$/, "")).join(". ") + ".";
}

export function StepSummary({
  step,
  index,
  total,
  name,
}: {
  step: PlaybackStep;
  index: number;
  total: number;
  name: string;
}) {
  return (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-step-summary>
      {name}. Step {index + 1} of {total}. {describeStep(step)}
    </p>
  );
}
