import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useStepPlayer } from "@/hooks/use-step-player";
import { InteractiveVisualizer } from "@/components/visualizations/InteractiveVisualizer";
import { getVisualization } from "@/lib/visualizations/registry";
import { describeStep } from "@/components/visualizations/StepSummary";

function mockMotion(matches: boolean) {
  const query = Object.assign(new EventTarget(), { matches });
  vi.stubGlobal("matchMedia", () => query);
  return (value: boolean) => {
    query.matches = value;
    query.dispatchEvent(new Event("change"));
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("stops playback on a preference change and requires an explicit restart", () => {
  vi.useFakeTimers();
  const setMotion = mockMotion(false);
  const { result } = renderHook(() => useStepPlayer(5, 1));
  act(() => result.current.toggle());
  act(() => vi.advanceTimersByTime(700));
  expect(result.current.index).toBe(1);
  act(() => setMotion(true));
  expect(result.current.playing).toBe(false);
  act(() => result.current.toggle());
  act(() => vi.advanceTimersByTime(2000));
  expect(result.current.index).toBe(1);
  act(() => result.current.next());
  expect(result.current.index).toBe(2);
  act(() => setMotion(false));
  expect(result.current.playing).toBe(false);
});

it.each(["bfs", "bubble-sort", "binary-search", "next-greater", "house-robber", "array-operations", "dijkstra-shortest-path"])(
  "keeps %s keyboard stepping and announces the current step with reduced motion",
  (id) => {
    mockMotion(true);
    const definition = getVisualization(id)!;
    render(<InteractiveVisualizer definition={definition} />);
    const play = screen.getByRole("button", { name: "Play execution" }) as HTMLButtonElement;
    expect(play.disabled).toBe(true);
    const region = screen.getByRole("region", { name: definition.name + " player" });
    const status = region.querySelector("[data-step-summary]")!;
    expect(status.textContent).toContain("Step 1 of");
    fireEvent.keyDown(region, { key: "ArrowRight" });
    expect(status.textContent).toContain("Step 2 of");
    if (id === "binary-search") expect(status.textContent).toContain("Pseudocode line 2");
    if (id === "bfs") expect(status.textContent).toContain("Current node A");
    fireEvent.keyDown(region, { key: "ArrowLeft" });
    expect(status.textContent).toContain("Step 1 of");
  },
);

it("includes zero-based comparison indices in the announcement", () => {
  expect(describeStep({
    message: "Compare",
    array: [4, 1],
    comparing: [0, 1],
    sortedIndices: [],
    swapped: false,
  })).toContain("Indices 0 and 1");
});
