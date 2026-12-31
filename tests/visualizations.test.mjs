/**
 * Visualization engine regression tests.
 *
 * Exercises the pure algorithm step generators and the central visualization
 * registry. Rendering is intentionally kept separate so execution and state
 * transitions can be verified without a DOM.
 *
 * Run with: node tests/visualizations.test.mjs
 */

import assert from "node:assert/strict";

const { DEFAULT_GRAPH_INPUT, graphNodes, parseGraphInput, generateBfsSteps, generateDfsSteps } =
  await import("../src/lib/visualizations/graph.ts");
const {
  DEFAULT_SORTING_INPUT,
  parseSortingInput,
  generateBubbleSortSteps,
  generateSelectionSortSteps,
  generateInsertionSortSteps,
  generateMergeSortSteps,
} = await import("../src/lib/visualizations/sorting.ts");
const {
  VISUALIZATIONS,
  getVisualization,
  getVisualizationForProblem,
  getRelatedPracticeProblems,
  getVisualizationsForTopic,
  isVisualizationSupported,
  RELATED_PRACTICE_PROBLEM_IDS,
  resolveRelatedPracticeProblems,
} = await import("../src/lib/visualizations/registry.ts");
const {
  LESSON_RESUME_STORAGE_KEY,
  clearResumableLesson,
  getDefaultStepCount,
  parseResumableLesson,
  readResumableLesson,
  saveResumableLesson,
} = await import("../src/lib/visualizations/lesson-resume.ts");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(`     ${err.message}`);
    failed++;
  }
}

function isSorted(values) {
  return values.every((value, i) => i === 0 || values[i - 1] <= value);
}

console.log("\n🔎 DSA Studio — Visualization Engine Tests\n");

const { comparisonLink, readComparison } = await import("../src/lib/visualizations/comparison-link.ts");

test("comparison links preserve the two lesson IDs and the signed applied values", () => {
  const input = { values: [-999, 2, -999, 0, 999] };
  const url = new URL(comparisonLink("https://example.org/visualizations/compare?other=1#old", "merge-sort", "bubble-sort", input));
  assert.deepEqual([...url.searchParams.keys()], ["compare"]);
  assert.equal(url.hash, "");
  const shared = readComparison(url.searchParams.get("compare"));
  assert.equal(shared.left.id, "merge-sort");
  assert.equal(shared.right.id, "bubble-sort");
  assert.deepEqual(shared.input, input);
});

test("comparison defaults are distinct from malformed or unsupported links", () => {
  assert.equal(readComparison(undefined), undefined);
  for (const value of [null, 1, [], "", "v2:bubble-sort:merge-sort:1,2",
    "v1:unknown:merge-sort:1,2", "v1:bubble-sort:bfs:1,2",
    "v1:merge-sort:selection-sort:2:3", "v1:merge-sort:selection-sort:1",
    "v1:bubble-sort:merge-sort:1,1000", "v1:bubble-sort:merge-sort:1,banana",
    "v1:bubble-sort:merge-sort:" + "1,".repeat(21), "x".repeat(257)]) {
    assert.equal(readComparison(value), null);
  }
});

test("BFS begins at the start node and visits every node exactly once", () => {
  const steps = generateBfsSteps(DEFAULT_GRAPH_INPUT);
  assert.ok(steps.length > 1);
  assert.deepEqual(steps[0].order, []);
  assert.deepEqual(steps[0].frontier, [DEFAULT_GRAPH_INPUT.start]);
  const last = steps[steps.length - 1];
  assert.equal(last.order[0], DEFAULT_GRAPH_INPUT.start);
  assert.equal(last.order.length, graphNodes(DEFAULT_GRAPH_INPUT).length);
  assert.equal(new Set(last.order).size, last.order.length);
  assert.equal(last.frontier.length, 0);
  assert.ok(steps.every((s) => s.frontierLabel === "Queue"));
});

test("BFS marks the current node as visited in its state transition", () => {
  const steps = generateBfsSteps(DEFAULT_GRAPH_INPUT);
  const visitStep = steps.find((s) => s.current === DEFAULT_GRAPH_INPUT.start);
  assert.ok(visitStep);
  assert.ok(visitStep.visited.includes(DEFAULT_GRAPH_INPUT.start));
  assert.ok(visitStep.order.includes(DEFAULT_GRAPH_INPUT.start));
});

test("DFS visits every node using a stack and reports stack state", () => {
  const steps = generateDfsSteps(DEFAULT_GRAPH_INPUT);
  const last = steps[steps.length - 1];
  assert.equal(last.order[0], DEFAULT_GRAPH_INPUT.start);
  assert.equal(last.order.length, graphNodes(DEFAULT_GRAPH_INPUT).length);
  assert.equal(new Set(last.order).size, last.order.length);
  assert.ok(steps.every((s) => s.frontierLabel === "Stack"));
  assert.equal(last.frontier.length, 0);
});

test("Bubble sort step sequence starts unsorted and ends sorted", () => {
  const steps = generateBubbleSortSteps(DEFAULT_SORTING_INPUT);
  assert.deepEqual(steps[0].array, DEFAULT_SORTING_INPUT.values);
  assert.ok(!isSorted(steps[0].array));
  const last = steps[steps.length - 1];
  assert.ok(isSorted(last.array));
  assert.equal(last.array.length, DEFAULT_SORTING_INPUT.values.length);
  assert.equal(last.sortedIndices.length, last.array.length);
  assert.ok(steps.some((s) => s.swapped));
});

test("Selection sort step sequence starts unsorted and ends sorted", () => {
  const steps = generateSelectionSortSteps(DEFAULT_SORTING_INPUT);
  assert.deepEqual(steps[0].array, DEFAULT_SORTING_INPUT.values);
  const last = steps[steps.length - 1];
  assert.ok(isSorted(last.array));
  assert.equal(last.array.length, DEFAULT_SORTING_INPUT.values.length);
  assert.ok(steps.some((s) => s.comparing !== null));
});

test("Insertion sort preserves input and traces duplicates, zero and negative values", () => {
  const input = { values: [3, -2, 0, -2, 1] };
  const steps = generateInsertionSortSteps(input);
  assert.deepEqual(input.values, [3, -2, 0, -2, 1]);
  assert.deepEqual(steps[0].array, input.values);
  assert.deepEqual(steps.at(-1).array, [-2, -2, 0, 1, 3]);
  assert.deepEqual(steps.at(-1).sortedIndices, [0, 1, 2, 3, 4]);
  assert.equal(
    generateInsertionSortSteps({ values: [1, 1, 2] }).some((step) => step.swapped),
    false,
  );
});

test("BFS discovers nodes individually and DFS reports skipped duplicate stack entries", () => {
  const input = {
    start: "A",
    edges: [
      ["A", "B"],
      ["A", "C"],
      ["B", "C"],
      ["X", "Y"],
    ],
  };
  const bfs = generateBfsSteps(input);
  const discoveries = bfs.filter((step) => step.activeEdge);
  assert.deepEqual(
    discoveries.map((step) => step.frontier),
    [["B"], ["B", "C"]],
  );
  assert.deepEqual(bfs.at(-1).order, ["A", "B", "C"]);
  const dfs = generateDfsSteps(input);
  assert.deepEqual(dfs.at(-1).order, ["A", "B", "C"]);
  assert.deepEqual(dfs.at(-1).frontier, []);
});

test("Sorting steps never mutate earlier snapshots", () => {
  const steps = generateBubbleSortSteps({ values: [3, 2, 1] });
  const snapshots = steps.map((s) => [...s.array]);
  assert.ok(steps.length > 1);
  steps.slice(1).forEach((s) => assert.notEqual(s.array, steps[0].array));
  assert.deepEqual(
    steps.map((s) => s.array),
    snapshots,
    "each recorded step must remain stable for prev/next navigation",
  );
});
test("Graph input parser accepts valid edges and rejects malformed input", () => {
  const valid = parseGraphInput("A-B, B-C");
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.input.edges, [
    ["A", "B"],
    ["B", "C"],
  ]);
  assert.equal(valid.input.start, "A");

  assert.equal(parseGraphInput("").ok, false);
  assert.equal(parseGraphInput("AB").ok, false);
  assert.equal(parseGraphInput("A-A").ok, false);
});
test("Dijkstra handles weighted shortest paths and edge cases", () => {
  const definition = getVisualization("dijkstra-shortest-path");
  assert.ok(definition, "Dijkstra lesson should be registered");

  // Default graph: shortest path A -> C -> B -> D costs 5.
  const defaultInput = definition.parseInput(definition.defaultValueText);
  assert.equal(defaultInput.ok, true);

  const defaultSteps = definition.generateSteps(defaultInput.input);
  assert.ok(defaultSteps.length >= 3);

  const finalFacts = defaultSteps.at(-1).facts;
  const distance = (node) => finalFacts.find((fact) => fact.label === `Distance to ${node}`)?.value;

  assert.equal(distance("A"), 0);
  assert.equal(distance("C"), 2);
  assert.equal(distance("B"), 3);
  assert.equal(distance("D"), 5);
  assert.equal(distance("X"), "∞");
  assert.equal(distance("Y"), "∞");

  // Zero-weight edges are valid.
  const zeroWeight = definition.parseInput("A-B:0, B-C:2 | A");
  assert.equal(zeroWeight.ok, true);

  const zeroFacts = definition.generateSteps(zeroWeight.input).at(-1).facts;
  assert.equal(zeroFacts.find((fact) => fact.label === "Distance to B")?.value, 0);
  assert.equal(zeroFacts.find((fact) => fact.label === "Distance to C")?.value, 2);

  // A later route must improve B's earlier tentative distance.
  const improved = definition.parseInput("A-B:10, A-C:1, C-B:1 | A");
  assert.equal(improved.ok, true);

  const improvedSteps = definition.generateSteps(improved.input);
  const relaxations = improvedSteps.filter(
    (step) =>
      step.facts.some((fact) => fact.label === "Current edge" && fact.value === "C-B") &&
      step.facts.some((fact) => fact.label === "Updated" && fact.value === "Yes"),
  );

  assert.ok(relaxations.length > 0, "C-B should improve B's tentative distance");
  assert.equal(improvedSteps.at(-1).facts.find((fact) => fact.label === "Distance to B")?.value, 2);

  // Invalid inputs.
  assert.equal(definition.parseInput("A-B:-1 | A").ok, false);
  assert.equal(definition.parseInput("A-B:abc | A").ok, false);
  assert.equal(definition.parseInput("A-B:2").ok, false);

  // ASCII lowercase is accepted and normalized.
  assert.equal(definition.parseInput("a-b:1 | a").ok, true);

  // Unicode characters that uppercase to ASCII letters must be rejected.
  assert.equal(definition.parseInput("A-ſ:1 | A").ok, false);
  assert.equal(definition.parseInput("A-S:1 | ſ").ok, false);

  // Duplicate edges are detected regardless of direction and letter case.
  assert.equal(definition.parseInput("A-B:1, b-a:2 | A").ok, false);
});
test("Sorting input parser validates numeric ranges and counts", () => {
  const valid = parseSortingInput("5, 3, 1");
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.input.values, [5, 3, 1]);

  assert.equal(parseSortingInput("").ok, false);
  assert.equal(parseSortingInput("5").ok, false);
  assert.equal(parseSortingInput("a,b").ok, false);
  assert.equal(parseSortingInput("1.5, 2").ok, false);
  assert.equal(parseSortingInput("3.0, 2").ok, false);
  assert.equal(parseSortingInput("1e2, 2").ok, false);
  assert.equal(parseSortingInput("0x10, 2").ok, false);
  assert.equal(parseSortingInput("0b101, 2").ok, false);
  assert.equal(parseSortingInput("0o10, 2").ok, false);
  assert.equal(parseSortingInput("+5, 2").ok, false);
  assert.equal(parseSortingInput("1000, 2").ok, false);
  assert.equal(parseSortingInput(Array.from({ length: 21 }, () => "1").join(",")).ok, false);
});

test("Registry exposes unique identifiers and topic mappings", () => {
  const ids = VISUALIZATIONS.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(getVisualization("bfs"));
  assert.ok(getVisualization("dfs"));
  assert.ok(getVisualization("bubble-sort"));
  assert.ok(getVisualization("selection-sort"));
  assert.ok(getVisualization("merge-sort"));
  assert.equal(getVisualization("unknown"), undefined);

  assert.equal(getVisualizationsForTopic("graphs").length, 2);
  assert.equal(getVisualizationsForTopic("sorting").length, 4);
  assert.equal(getVisualizationsForTopic("trees").length, 3);
});

test("Unsupported algorithms are not reported as visualizable", () => {
  assert.equal(isVisualizationSupported("graphs", "BFS"), true);
  assert.equal(isVisualizationSupported("sorting", "Bubble Sort"), true);
  assert.equal(isVisualizationSupported("trees", "Inorder Traversal"), true);
  assert.equal(isVisualizationSupported("graphs", "Dijkstra"), false);
});

test("Related practice mappings resolve to at most three available catalog problems", () => {
  assert.deepEqual(RELATED_PRACTICE_PROBLEM_IDS, {
    "binary-search": ["binary-search", "search-insert-position", "sqrtx"],
    "maximum-subarray": [
      "maximum-subarray",
      "maximum-product-subarray",
      "maximum-sum-of-two-non-overlapping-subarrays",
    ],
    "fenwick-prefix-query": [
      "range-sum-query-mutable",
      "gfg-count-inversions-fenwick",
      "count-of-smaller-numbers-after-self-seg",
    ],
  });
  const catalog = Object.fromEntries(
    Object.values(RELATED_PRACTICE_PROBLEM_IDS)
      .flat()
      .map((id) => [
        id,
        {
          id,
          title: id,
          url: `https://example.com/${id}`,
          platform: "LeetCode",
          difficulty: "Easy",
        },
      ]),
  );
  for (const [visualizationId, problemIds] of Object.entries(RELATED_PRACTICE_PROBLEM_IDS)) {
    const problems = getRelatedPracticeProblems(visualizationId, (id) => catalog[id]);
    assert.ok(problems.length > 0, visualizationId);
    assert.ok(problems.length <= 3, visualizationId);
    assert.deepEqual(
      problems.map((problem) => problem.id),
      problemIds,
    );
    assert.ok(problems.every((problem) => problem.difficulty));
  }
});

test("Related practice skips unavailable catalog entries and returns no results for fallback", () => {
  const availableProblem = {
    id: "binary-search",
    title: "Binary Search",
    url: "https://example.com/binary-search",
    platform: "LeetCode",
    difficulty: "Easy",
  };
  const partialCatalog = { [availableProblem.id]: availableProblem };
  assert.deepEqual(
    resolveRelatedPracticeProblems(
      ["binary-search", "retired-problem"],
      (id) => partialCatalog[id],
    ),
    [availableProblem],
  );
  assert.deepEqual(
    resolveRelatedPracticeProblems(["retired-problem"], () => undefined),
    [],
  );
  assert.deepEqual(
    getRelatedPracticeProblems("unmapped-visualization", () => undefined),
    [],
  );
});

test("Revision resolves registered problem IDs and leaves other problems unsupported", () => {
  assert.equal(getVisualizationForProblem("gfg-bfs"), getVisualization("bfs"));
  assert.equal(getVisualizationForProblem("gfg-dfs"), getVisualization("dfs"));
  assert.equal(getVisualizationForProblem("gfg-bubble-sort"), getVisualization("bubble-sort"));
  assert.equal(
    getVisualizationForProblem("gfg-selection-sort"),
    getVisualization("selection-sort"),
  );
  assert.equal(
    getVisualizationForProblem("gfg-insertion-sort"),
    getVisualization("insertion-sort"),
  );
  assert.equal(getVisualizationForProblem("sort-an-array"), undefined);
});

test("Binary search traces found and absent targets and rejects unsorted input", () => {
  const algorithm = getVisualization("binary-search");
  assert.equal(algorithm.parseInput("4 | 5, 2, 4").ok, false);
  const present = algorithm.parseInput("4 | -1, 0, 4, 9");
  const absent = algorithm.parseInput("5 | -1, 0, 4, 9");
  assert.equal(algorithm.generateSteps(present.input).at(-1).search.found, true);
  const end = algorithm.generateSteps(absent.input).at(-1).search;
  assert.equal(end.found, false);
  assert.ok(end.left > end.right);
});

test("Tree traversals preserve left/right structure in a sparse tree", () => {
  for (const [id, expected] of [
    ["tree-inorder", ["B", "A", "D", "C"]],
    ["tree-preorder", ["A", "B", "C", "D"]],
    ["tree-postorder", ["B", "D", "C", "A"]],
  ]) {
    const algorithm = getVisualization(id);
    assert.equal(algorithm.parseInput("A, -, B, C").ok, false);
    const tree = algorithm.parseInput("A, B, C, -, -, D");
    const end = algorithm.generateSteps(tree.input).at(-1);
    assert.deepEqual(end.order, expected);
    assert.deepEqual(end.frontier, []);
  }
});

test("Monotonic stack resolves next strictly greater values", () => {
  const algorithm = getVisualization("next-greater");
  const steps = algorithm.generateSteps({ values: [4, 4, 2, 5, 1] });
  assert.deepEqual(steps.at(-1).monotonic.next, [5, 5, 5, null, null]);
  assert.deepEqual(steps[0].monotonic.next, [null, null, null, null, null]);
});

test("Two pointers handles duplicates and no-match cases without reusing an index", () => {
  const definition = getVisualization("two-pointer-sum");
  const matched = definition.parseInput("1998 | 1, 999, 999");
  assert.equal(matched.ok, true);
  const last = definition.generateSteps(matched.input).at(-1).pointers;
  assert.deepEqual([last.left, last.right, last.sum, last.found], [1, 2, 1998, true]);
  const absent = definition.parseInput("8 | 1, 4, 10");
  assert.equal(definition.generateSteps(absent.input).at(-1).pointers.found, false);
});

test("House Robber records immutable prefix totals and supports one house", () => {
  const definition = getVisualization("house-robber");
  assert.equal(definition.parseInput("-1, 5").ok, false);
  const single = definition.parseInput("9");
  assert.deepEqual(definition.generateSteps(single.input).at(-1).dynamic.best, [9]);
  const steps = definition.generateSteps(definition.defaultInput);
  assert.deepEqual(steps[0].dynamic.best, []);
  assert.deepEqual(steps.at(-1).dynamic.best, [2, 7, 11, 11, 12]);
});

test("Every registry definition produces a usable default step sequence", () => {
  for (const definition of VISUALIZATIONS) {
    const steps = definition.generateSteps(definition.defaultInput);
    assert.ok(steps.length >= 2, `${definition.id} should have multiple steps`);
    assert.ok(typeof steps[0].message === "string");
    const parsed = definition.parseInput(definition.defaultValueText);
    assert.equal(parsed.ok, true, `${definition.id} default input should parse`);
  }
});

test("Every visualization definition includes comprehensive theory and valid learning resources", () => {
  for (const definition of VISUALIZATIONS) {
    const { theory } = definition;
    assert.ok(theory, `${definition.id} must have theory object`);
    assert.ok(theory.overview.length > 20, `${definition.id} overview must be detailed`);
    assert.ok(theory.principles.length >= 2, `${definition.id} must have multiple principles`);
    assert.ok(
      theory.workingProcess.length >= 3,
      `${definition.id} must have working process steps`,
    );
    assert.ok(theory.pseudocode.length > 10, `${definition.id} must have pseudocode`);
    assert.ok(
      theory.exampleWalkthrough.steps.length >= 3,
      `${definition.id} must have walkthrough steps`,
    );
    assert.ok(theory.complexity.timeWorst, `${definition.id} must have worst time complexity`);
    assert.ok(theory.complexity.space, `${definition.id} must have space complexity`);
    assert.ok(
      theory.resources.length >= 1,
      `${definition.id} must have external learning resources`,
    );
    for (const res of theory.resources) {
      assert.ok(res.title, "resource title required");
      assert.ok(res.source, "resource source required");
      assert.ok(res.url.startsWith("https://"), `resource url must be https: ${res.url}`);
    }
  }
});

function finalMetrics(steps) {
  const last = steps.at(-1).metrics;
  assert.ok(last, "every sorting step must expose cumulative metrics");
  return { comparisons: last.comparisons, writes: last.writes };
}

function assertMetricsGrowSensibly(steps) {
  for (let i = 1; i < steps.length; i++) {
    const previous = steps[i - 1].metrics;
    const current = steps[i].metrics;
    assert.ok(current.comparisons >= previous.comparisons);
    assert.ok(current.writes >= previous.writes);
    assert.ok(current.comparisons - previous.comparisons <= 1);
    assert.equal(
      current.writes - previous.writes,
      steps[i].swapped ? 2 : 0,
      "each swap must add exactly two array writes",
    );
  }
  assert.deepEqual(steps[0].metrics, { comparisons: 0, writes: 0 });
}

test("Bubble sort counts comparisons and writes for known inputs", () => {
  const walkthrough = generateBubbleSortSteps({ values: [5, 1, 4, 2, 8] });
  assert.deepEqual(walkthrough.at(-1).array, [1, 2, 4, 5, 8]);
  assert.deepEqual(finalMetrics(walkthrough), { comparisons: 9, writes: 8 });
  assert.equal(walkthrough.filter((s) => s.comparing !== null).length, 9);
  assertMetricsGrowSensibly(walkthrough);

  const sorted = generateBubbleSortSteps({ values: [1, 2, 3] });
  assert.deepEqual(finalMetrics(sorted), { comparisons: 2, writes: 0 });

  const reversed = generateBubbleSortSteps({ values: [3, 2, 1] });
  assert.deepEqual(finalMetrics(reversed), { comparisons: 3, writes: 6 });
});

test("Selection sort counts comparisons and writes for known inputs", () => {
  const reversed = generateSelectionSortSteps({ values: [3, 2, 1] });
  assert.deepEqual(reversed.at(-1).array, [1, 2, 3]);
  assert.deepEqual(finalMetrics(reversed), { comparisons: 3, writes: 2 });
  assertMetricsGrowSensibly(reversed);

  const sorted = generateSelectionSortSteps({ values: [1, 2, 3] });
  assert.deepEqual(finalMetrics(sorted), { comparisons: 3, writes: 0 });

  const duplicate = generateSelectionSortSteps({ values: [2, 2, 1] });
  assert.deepEqual(duplicate.at(-1).array, [1, 2, 2]);
  assert.deepEqual(finalMetrics(duplicate), { comparisons: 3, writes: 2 });
});

test("Insertion sort counts comparisons and writes for known inputs", () => {
  const reversed = generateInsertionSortSteps({ values: [3, 2, 1] });
  assert.deepEqual(reversed.at(-1).array, [1, 2, 3]);
  assert.deepEqual(finalMetrics(reversed), { comparisons: 3, writes: 6 });
  assertMetricsGrowSensibly(reversed);

  const sorted = generateInsertionSortSteps({ values: [1, 2, 3] });
  assert.deepEqual(finalMetrics(sorted), { comparisons: 2, writes: 0 });

  const duplicates = generateInsertionSortSteps({ values: [4, 2, 4, -1, 2] });
  assert.deepEqual(duplicates.at(-1).array, [-1, 2, 2, 4, 4]);
  assert.deepEqual(finalMetrics(duplicates), { comparisons: 8, writes: 12 });
});

test("Sorting counters stay at zero for empty and single-element arrays", () => {
  for (const generateSteps of [
    generateBubbleSortSteps,
    generateSelectionSortSteps,
    generateInsertionSortSteps,
    generateMergeSortSteps,
  ]) {
    assert.deepEqual(finalMetrics(generateSteps({ values: [] })), { comparisons: 0, writes: 0 });
    assert.deepEqual(finalMetrics(generateSteps({ values: [7] })), { comparisons: 0, writes: 0 });
  }
});

test("Sorting counters match the number of comparison steps for every default input", () => {
  for (const [generateSteps, isComparisonStep] of [
    [generateBubbleSortSteps, (step) => step.comparing !== null],
    [generateSelectionSortSteps, (step) => step.comparing !== null && !step.swapped],
    [generateInsertionSortSteps, (step) => step.comparing !== null && !step.swapped],
  ]) {
    const steps = generateSteps(DEFAULT_SORTING_INPUT);
    assert.ok(isSorted(steps.at(-1).array));
    assert.equal(
      finalMetrics(steps).comparisons,
      steps.filter(isComparisonStep).length,
      "comparisons must equal the number of recorded comparisons",
    );
    assertMetricsGrowSensibly(steps);
  }
});

test("Merge sort comparison snapshots preserve both source values", () => {
  const steps = generateMergeSortSteps({ values: [2, 1] });
  const comparison = steps.find((step) => step.comparing !== null);
  assert.ok(comparison);
  assert.deepEqual(comparison.array, [2, 1]);
  assert.deepEqual(comparison.mergeOutput, [1]);
  assert.deepEqual(steps.at(-1).array, [1, 2]);
});

test("Merge sort shows split and merge phases and handles duplicates and negative values", () => {
  const input = { values: [4, -2, 4, 1, -2] };
  const steps = generateMergeSortSteps(input);
  assert.deepEqual(input.values, [4, -2, 4, 1, -2]);
  assert.deepEqual(steps[0].array, input.values);
  assert.deepEqual(steps.at(-1).array, [-2, -2, 1, 4, 4]);
  assert.ok(steps.some((step) => step.message.startsWith("Split range")));
  assert.ok(steps.some((step) => step.message.startsWith("Merge sorted ranges")));
  assert.ok(steps.some((step) => step.message.startsWith("Write merged range")));

  const comparison = steps.find((step) => step.mergeOutput?.length && step.comparing);
  assert.ok(
    comparison,
    "merge snapshots should include comparison highlights and a temporary buffer",
  );
  const [leftIndex, rightIndex] = comparison.comparing;
  assert.deepEqual(comparison.array.slice(leftIndex, rightIndex + 1), [4, -2]);
  assert.deepEqual(comparison.mergeOutput, [-2]);
  assert.deepEqual(generateMergeSortSteps({ values: [-3, -1, 0, 2] }).at(-1).array, [-3, -1, 0, 2]);
  assert.deepEqual(generateMergeSortSteps({ values: [4, 3, 2, 1] }).at(-1).array, [1, 2, 3, 4]);
  assert.deepEqual(generateMergeSortSteps({ values: [1, 2] }).at(-1).sortedIndices, [0, 1]);
});

test("Lesson resume storage saves, validates, and clears independently of problem progress", () => {
  const store = new Map([["dsa-sheet-progress-v1", '{"two-sum":{"completed":true}}']]);
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };

  const binary = getVisualization("binary-search");
  assert.ok(binary);
  const totalSteps = getDefaultStepCount(binary);
  assert.ok(totalSteps >= 2);

  assert.equal(saveResumableLesson("binary-search", 2, storage), true);
  const resumed = readResumableLesson(storage);
  assert.equal(resumed?.definition.id, "binary-search");
  assert.equal(resumed?.step, 2);
  assert.equal(resumed?.totalSteps, totalSteps);

  // Last step remains resumable (Option A)
  assert.equal(saveResumableLesson("binary-search", totalSteps, storage), true);
  assert.equal(readResumableLesson(storage)?.step, totalSteps);

  // Deleted lessons and invalid steps are rejected and cleaned up safely
  assert.equal(parseResumableLesson('{"id":"deleted-lesson","step":2}'), null);
  store.set(LESSON_RESUME_STORAGE_KEY, '{"id":"deleted-lesson","step":2}');
  assert.equal(readResumableLesson(storage), null);
  assert.equal(store.has(LESSON_RESUME_STORAGE_KEY), false);

  for (const bad of [
    "not-json",
    "[]",
    '{"id":"","step":2}',
    '{"id":"binary-search","step":0}',
    '{"id":"binary-search","step":-1}',
    '{"id":"binary-search","step":1.5}',
    '{"id":"binary-search","step":"2"}',
    `{"id":"binary-search","step":${totalSteps + 1}}`,
  ]) {
    store.set(LESSON_RESUME_STORAGE_KEY, bad);
    assert.equal(readResumableLesson(storage), null, `expected null for ${bad}`);
    assert.equal(store.has(LESSON_RESUME_STORAGE_KEY), false);
  }

  // Clear leaves problem progress intact
  saveResumableLesson("binary-search", 2, storage);
  clearResumableLesson(storage);
  assert.equal(readResumableLesson(storage), null);
  assert.equal(store.get("dsa-sheet-progress-v1"), '{"two-sum":{"completed":true}}');
});

console.log(`\n📊 Results: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
