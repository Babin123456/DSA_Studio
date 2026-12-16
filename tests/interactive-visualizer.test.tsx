import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InteractiveVisualizer } from "@/components/visualizations/InteractiveVisualizer";
import { SpatialTimeline } from "@/components/visualizations/SpatialTimeline";
import { getSwapPair } from "@/lib/visualizations/swap-motion";
import { generateBubbleSortSteps, generateMergeSortSteps } from "@/lib/visualizations/sorting";
import {
  clearResumableLesson,
  LESSON_RESUME_STORAGE_KEY,
  readResumableLesson,
} from "@/lib/visualizations/lesson-resume";
import { getProblem, TOPICS } from "@/data/problems";
import {
  getRelatedPracticeProblems,
  getVisualization,
  getVisualizationsForTopic,
  VISUALIZATIONS,
} from "@/lib/visualizations/registry";
import { getVisualizationScenarios } from "@/lib/visualizations/scenarios";

afterEach(cleanup);

describe("InteractiveVisualizer", () => {
  it("lets learners predict a binary-search move and clears the answer after seeking", () => {
    render(<InteractiveVisualizer definition={getVisualization("binary-search")!} />);
    const next = screen.getByRole("button", { name: "Next step" });
    fireEvent.click(next);
    const firstGuide = within(screen.getByRole("complementary", { name: "Step guide" }));
    fireEvent.click(firstGuide.getByRole("button", { name: "Left half" }));
    expect(firstGuide.getByRole("status").textContent).toContain("Try again");
    fireEvent.click(firstGuide.getByRole("button", { name: "Right half" }));
    expect(firstGuide.getByRole("status").textContent).toContain("Keep the right half");

    fireEvent.click(next);
    fireEvent.click(next);
    const nextGuide = within(screen.getByRole("complementary", { name: "Step guide" }));
    expect(nextGuide.queryByRole("status")).toBeNull();
    fireEvent.click(nextGuide.getByRole("button", { name: "Left half" }));
    expect(nextGuide.getByRole("status").textContent).toContain("Keep the left half");

    fireEvent.click(next);
    fireEvent.click(next);
    const finalGuide = within(screen.getByRole("complementary", { name: "Step guide" }));
    fireEvent.click(finalGuide.getByRole("button", { name: "Found it" }));
    expect(finalGuide.getByRole("status").textContent).toContain("matches the target");
  });

  it("offers only available frames in the spatial timeline", () => {
    const onSeek = vi.fn();
    const { rerender } = render(
      <SpatialTimeline
        index={0}
        steps={[{ message: "Start" }, { message: "Compare" }]}
        onSeek={onSeek}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Before/ }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /After.*Compare/ }));
    expect(onSeek).toHaveBeenCalledWith(1);
    rerender(
      <SpatialTimeline
        index={1}
        steps={[{ message: "Start" }, { message: "Compare" }]}
        onSeek={onSeek}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /After/ }).disabled).toBe(true);
  });

  it("moves only bars that trade positions and leaves equal values or merge writes still", () => {
    const [start, swap] = generateBubbleSortSteps({ values: [4, -2, 4] });
    expect(getSwapPair(start, swap)).toEqual([0, 1]);
    const [equal, check] = generateBubbleSortSteps({ values: [4, 4] });
    expect(getSwapPair(equal, check)).toBeNull();

    const merge = generateMergeSortSteps({ values: [4, -2] });
    expect(merge.slice(1).every((step, index) => getSwapPair(merge[index], step) === null)).toBe(
      true,
    );
  });

  it("resolves related practice IDs against the catalog and ignores inherited keys", () => {
    expect(getRelatedPracticeProblems("binary-search", getProblem).map(({ id }) => id)).toEqual([
      "binary-search",
      "search-insert-position",
      "sqrtx",
    ]);
    expect(getRelatedPracticeProblems("constructor", getProblem)).toEqual([]);
    expect(getRelatedPracticeProblems("__proto__", getProblem)).toEqual([]);
  });

  it("provides a playable lesson for every catalog topic", () => {
    for (const topic of TOPICS) {
      expect(getVisualizationsForTopic(topic.slug).length, topic.name).toBeGreaterThan(0);
    }
  });

  it("provides a valid alternate case for every algorithm lesson", () => {
    for (const definition of VISUALIZATIONS) {
      if (definition.id === "array-operations") continue;
      const scenarios = getVisualizationScenarios(definition);
      expect(scenarios.length, definition.id).toBeGreaterThan(0);
      for (const [label, text] of scenarios) {
        expect(definition.parseInput(text).ok, definition.id + " " + label).toBe(true);
      }
    }
  });

  it("offers the edge cases from the issue for Binary Search and Maximum Subarray", () => {
    const binary = getVisualization("binary-search")!;
    const labels = getVisualizationScenarios(binary).map(([label]) => label);
    expect(labels).toContain("Target missing");
    expect(labels).toContain("Duplicate values");

    const absent = getVisualizationScenarios(binary).find(([label]) => label === "Target missing")!;
    const absentInput = binary.parseInput(absent[1]);
    if (!absentInput.ok) throw new Error(absentInput.error);
    expect(binary.generateSteps(absentInput.input).at(-1)?.message).toContain("absent");

    const duplicates = getVisualizationScenarios(binary).find(
      ([label]) => label === "Duplicate values",
    )!;
    const { values } = (
      binary.parseInput(duplicates[1]) as { ok: true; input: { values: number[] } }
    ).input;
    expect(new Set(values).size).toBeLessThan(values.length);

    const maximum = getVisualization("maximum-subarray")!;
    const allNegative = getVisualizationScenarios(maximum).find(
      ([label]) => label === "All negative",
    )!;
    expect(allNegative[1].split(",").every((value) => Number(value) < 0)).toBe(true);
    const parsed = maximum.parseInput(allNegative[1]);
    if (!parsed.ok || maximum.kind !== "trace") throw new Error("Invalid All negative preset");
    expect(maximum.generateSteps(parsed.input).at(-1)?.facts).toContainEqual({
      label: "Best sum",
      value: -2,
    });
  });

  it("applies a preset through the parser, restarts playback, and keeps it editable", () => {
    const definition = getVisualization("binary-search")!;
    render(<InteractiveVisualizer definition={definition} />);
    const timeline = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });

    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(timeline.value).toBe("2");

    const preset = screen.getByRole("button", { name: "Duplicate values" });
    fireEvent.click(preset);
    expect(timeline.value).toBe("0");
    expect(preset.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Look for:/).parentElement?.textContent).toContain("index 3");

    fireEvent.click(screen.getByRole("button", { name: "Custom input" }));
    const textbox = screen.getByRole<HTMLTextAreaElement>("textbox");
    expect(textbox.value).toBe("4 | 1, 4, 4, 4, 4, 4, 9");
    fireEvent.change(textbox, { target: { value: "9 | 1, 4, 4, 4, 4, 4, 9" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply input" }));
    expect(timeline.value).toBe("0");
    expect(preset.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText(/Look for:/)).toBeNull();
  });

  it("shows array shifts and lets a completed result feed the next operation", () => {
    const definition = getVisualization("array-operations")!;
    render(<InteractiveVisualizer definition={definition} />);
    fireEvent.click(screen.getByRole("button", { name: "Trace insert" }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Use result" }).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByText("Move index 3 to 4.")).toBeDefined();
    const timeline = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });
    fireEvent.change(timeline, { target: { value: timeline.max } });
    fireEvent.click(screen.getByRole("button", { name: "Use result" }));
    expect(screen.getByLabelText<HTMLInputElement>("Array values").value).toBe("4, 5, 7, -2, 9");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.change(screen.getByLabelText("Index"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Trace delete" }));
    expect(screen.getByRole("alert").textContent).toContain("Use an index from 0 to 4.");
  });

  it("makes every supported array operation directly selectable", () => {
    const definition = getVisualization("array-operations")!;
    render(<InteractiveVisualizer definition={definition} />);

    for (const operation of [
      "Access",
      "Update",
      "Insert",
      "Append",
      "Delete",
      "Pop",
      "Search",
      "Traverse",
      "Swap",
      "Reverse",
    ]) {
      const button = screen.getByRole("button", { name: operation });
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed"), operation).toBe("true");
    }
  });

  it("keeps the Binary Search comparison count and pseudocode in sync with keyboard navigation", () => {
    const definition = getVisualization("binary-search")!;
    render(<InteractiveVisualizer definition={definition} initialStep={2} />);
    const region = screen.getByRole("region", { name: "Binary Search player" });
    expect(screen.getByText("Compare the midpoint", { selector: "h3" })).toBeDefined();
    expect(screen.getByText("Comparisons").nextElementSibling?.textContent).toBe("1");
    fireEvent.keyDown(region, { key: "ArrowRight" });
    expect(screen.getByText("Discard the left half", { selector: "h3" })).toBeDefined();
    expect(
      screen
        .getByText("if array[mid] < target: left = mid + 1")
        .parentElement?.getAttribute("aria-current"),
    ).toBe("step");
  });

  it("derives the Fenwick result from custom input and rejects an oversized prefix", () => {
    const definition = getVisualization("fenwick-prefix-query");
    if (definition?.kind !== "trace") throw new Error("Missing Fenwick lesson");
    expect(definition.parseInput("1, 4, 2 | 4").ok).toBe(false);
    const parsed = definition.parseInput("1, 4, 2 | 2");
    if (!parsed.ok) throw new Error(parsed.error);
    expect(definition.generateSteps(parsed.input).at(-1)?.facts).toEqual([
      { label: "Prefix sum", value: 5 },
    ]);
  });

  it("shows cumulative comparison and write counts that follow the current sorting step", () => {
    const definition = getVisualization("bubble-sort")!;
    render(<InteractiveVisualizer definition={definition} />);
    const counters = () =>
      [...screen.getByLabelText("Algorithm work counters").querySelectorAll("dd")].map(
        (node) => node.textContent,
      );

    expect(counters()).toEqual(["0", "0"]);
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(counters()).toEqual(["1", "2"]);
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(counters()).toEqual(["2", "2"]);
    fireEvent.click(screen.getByRole("button", { name: "Previous step" }));
    expect(counters()).toEqual(["1", "2"]);

    const timeline = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });
    fireEvent.change(timeline, { target: { value: timeline.max } });
    expect(counters()).toEqual(["20", "20"]);
    fireEvent.click(screen.getByRole("button", { name: "Replay execution" }));
    expect(counters()).toEqual(["0", "0"]);
  });

  it("recomputes sorting counters for custom input and after restoring the default", () => {
    const definition = getVisualization("bubble-sort")!;
    render(<InteractiveVisualizer definition={definition} />);
    const counters = () =>
      [...screen.getByLabelText("Algorithm work counters").querySelectorAll("dd")].map(
        (node) => node.textContent,
      );

    fireEvent.click(screen.getByRole("button", { name: "Custom input" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "1, 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply input" }));
    expect(counters()).toEqual(["0", "0"]);

    const timeline = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });
    fireEvent.change(timeline, { target: { value: timeline.max } });
    expect(counters()).toEqual(["1", "0"]);

    fireEvent.click(screen.getByRole("button", { name: "Custom input" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore default" }));
    expect(counters()).toEqual(["0", "0"]);
    fireEvent.change(timeline, { target: { value: timeline.max } });
    expect(counters()).toEqual(["20", "20"]);
  });

  it("seeks, restarts playback, and resets when applying an equally long trace", () => {
    const definition = getVisualization("selection-sort");
    if (!definition) throw new Error("Missing selection sort");
    render(<InteractiveVisualizer definition={definition} />);

    const timeline = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });
    const length = timeline.max;
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(timeline.value).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Custom input" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "90, 12, 41, -15, 32, 81, 22" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply input" }));
    expect(timeline.max).toBe(length);
    expect(timeline.value).toBe("0");
    expect(screen.getByRole("img", { name: /Array: 90, 12, 41, -15/ })).toBeDefined();

    fireEvent.change(timeline, { target: { value: timeline.max } });
    expect(screen.getByRole("status").textContent).toContain("Array sorted.");
    fireEvent.click(screen.getByRole("button", { name: "Replay execution" }));
    expect(timeline.value).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "Pause execution" }));
    expect(screen.getByRole("button", { name: "Play execution" })).toBeDefined();
  });

  it("scrolls the active walkthrough step into view without stealing focus and respects reduced motion", () => {
    const originalMatchMedia = window.matchMedia;
    let reducedMotion = false;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotion : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const definition = getVisualization("binary-search")!;
      render(<InteractiveVisualizer definition={definition} />);

      const nav = screen.getByRole("navigation", { name: "Walkthrough steps" });
      const scrollToSpy = vi.fn();
      Object.defineProperty(nav, "scrollTo", { configurable: true, value: scrollToSpy });
      Object.defineProperty(nav, "clientWidth", { configurable: true, value: 360 });
      Object.defineProperty(nav, "scrollWidth", { configurable: true, value: 1200 });
      Object.defineProperty(nav, "clientLeft", { configurable: true, value: 0 });
      Object.defineProperty(nav, "scrollLeft", { configurable: true, value: 0, writable: true });
      vi.spyOn(nav, "getBoundingClientRect").mockReturnValue({
        left: 16,
        right: 376,
        top: 0,
        bottom: 48,
        width: 360,
        height: 48,
        x: 16,
        y: 0,
        toJSON: () => ({}),
      });

      const stepButtons = [...nav.querySelectorAll("button")];
      stepButtons.forEach((button, i) => {
        vi.spyOn(button, "getBoundingClientRect").mockReturnValue({
          left: 16 + i * 200,
          right: 16 + i * 200 + 180,
          top: 8,
          bottom: 40,
          width: 180,
          height: 32,
          x: 16 + i * 200,
          y: 8,
          toJSON: () => ({}),
        });
      });

      const nextButton = screen.getByRole("button", { name: "Next step" });
      nextButton.focus();
      fireEvent.click(nextButton);
      expect(document.activeElement).toBe(nextButton);
      expect(scrollToSpy).toHaveBeenLastCalledWith({ left: 110, behavior: "smooth" });

      fireEvent.click(nextButton);
      expect(document.activeElement).toBe(nextButton);
      expect(scrollToSpy).toHaveBeenLastCalledWith({ left: 310, behavior: "smooth" });

      reducedMotion = true;
      const slider = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });
      slider.focus();
      fireEvent.change(slider, { target: { value: slider.max } });
      expect(document.activeElement).toBe(slider);
      expect(scrollToSpy).toHaveBeenLastCalledWith({
        left: Math.min(840, Number(slider.max) * 200 - 90),
        behavior: "auto",
      });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("persists default-trace steps, preserves them at the end, and ignores custom traces", () => {
    clearResumableLesson();
    window.localStorage.setItem("dsa-sheet-progress-v1", '{"two-sum":{"completed":true}}');
    const binary = getVisualization("binary-search")!;

    const { unmount } = render(<InteractiveVisualizer definition={binary} persistResume />);
    expect(readResumableLesson()).toBeNull();

    // Stepping forward persists the 1-based step
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(readResumableLesson()).toMatchObject({
      definition: { id: "binary-search" },
      step: 2,
    });

    // Reaching the last step keeps it resumable (Option A)
    const slider = screen.getByRole<HTMLInputElement>("slider", { name: "Step timeline" });
    fireEvent.change(slider, { target: { value: slider.max } });
    const lastStep = Number(slider.max) + 1;
    expect(readResumableLesson()).toMatchObject({
      definition: { id: "binary-search" },
      step: lastStep,
    });

    // Switching to a preset/custom trace does not overwrite the saved default-trace step
    fireEvent.click(screen.getByRole("button", { name: "Duplicate values" }));
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(readResumableLesson()).toMatchObject({
      definition: { id: "binary-search" },
      step: lastStep,
    });

    // Restoring default and stepping to step 2 updates, then Reset clears
    fireEvent.click(screen.getByRole("button", { name: "Default" }));
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(readResumableLesson()?.step).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Reset visualization" }));
    expect(readResumableLesson()).toBeNull();
    unmount();

    // Without persistResume (e.g. topic dialog), stepping does not save resume state
    const bfs = getVisualization("bfs")!;
    render(<InteractiveVisualizer definition={bfs} />);
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(window.localStorage.getItem(LESSON_RESUME_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem("dsa-sheet-progress-v1")).toBe(
      '{"two-sum":{"completed":true}}',
    );
    window.localStorage.removeItem("dsa-sheet-progress-v1");
  });
});
