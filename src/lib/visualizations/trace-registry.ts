import {
  gcd,
  growth,
  hashing,
  maxSubarray,
  prefixSum,
  reverseList,
  runLength,
  slidingWindow,
  TraceInputError,
} from "./trace-steps.ts";
import {
  bits,
  dijkstra,
  fenwick,
  graphDistances,
  heap,
  intervals,
  kmp,
  recursion,
  spiral,
  trie,
} from "./trace-structures.ts";
import type { TraceInput, TraceStep, TraceVisualizationDefinition } from "./types.ts";
import {
  ARRAY_OPERATIONS_ID,
  ARRAY_OPERATION_CODE,
  traceArrayOperation,
} from "./array-operations.ts";

interface Lesson {
  id: string;
  topicSlug: string;
  name: string;
  description: string;
  insight: string;
  input: string;
  hint: string;
  code: string[];
  time: string;
  space: string;
  reference: string;
  trace: (input: string) => TraceStep[];
}

function defineLesson(lesson: Lesson): TraceVisualizationDefinition {
  const steps = lesson.trace(lesson.input);
  return {
    id: lesson.id,
    topicSlug: lesson.topicSlug,
    name: lesson.name,
    algorithm: lesson.name,
    kind: "trace",
    description: lesson.description,
    inputHint: lesson.hint,
    defaultValueText: lesson.input,
    defaultInput: { steps },
    parseInput(raw) {
      if (raw.length > 200) return { ok: false, error: "Use at most 200 characters." };
      try {
        const input: TraceInput = { steps: lesson.trace(raw) };
        return { ok: true, input };
      } catch (error) {
        if (!(error instanceof TraceInputError)) throw error;
        return { ok: false, error: error.message };
      }
    },
    generateSteps: (input) => input.steps,
    theory: {
      overview: lesson.description + " " + lesson.insight,
      principles: [lesson.insight, steps.at(-1)!.message],
      workingProcess: lesson.code,
      pseudocode: lesson.code.join("\n"),
      exampleWalkthrough: {
        title: "Work through the default example",
        description: lesson.input,
        steps: steps.map(({ title, message }) => title + ". " + message),
      },
      complexity: {
        timeBest: "—",
        timeAverage: "—",
        timeWorst: lesson.time,
        space: lesson.space,
      },
      resources: [
        {
          title: lesson.name,
          url: "https://en.wikipedia.org/wiki/" + lesson.reference,
          source: "Wikipedia",
        },
      ],
    },
  };
}

export const TRACE_VISUALIZATIONS = [
  {
    id: ARRAY_OPERATIONS_ID,
    topicSlug: "arrays",
    name: "Array Operations",
    description: "Trace indexed access, edits, shifts, scans, and swaps on the same array.",
    insight:
      "Reading or writing a known slot takes constant time. Inserting or deleting in the middle can move every later element.",
    input: "4, 7, -2, 9 | insert | 1 | 5",
    hint: "Choose an operation. Array indices start at zero.",
    code: ARRAY_OPERATION_CODE,
    time: "O(n)",
    space: "O(1) per operation",
    reference: "Array_(data_structure)",
    trace: (input: string) => traceArrayOperation(input).steps,
  },
  {
    id: "growth-rates",
    topicSlug: "math",
    name: "Compare Growth Rates",
    description:
      "Double the input and compare constant, logarithmic, linear, and quadratic operation counts on a fixed scale.",
    insight:
      "These counts illustrate growth as input increases. They are mathematical examples of work, independent of machine speed.",
    input: "3",
    hint: "Starting input size from 2 to 16.",
    code: [
      "Choose an initial input size n",
      "Measure 1, ceil(log₂ n), n, and n²",
      "Double n and compare on the same scale",
    ],
    time: "O(1) to O(n²)",
    space: "Varies",
    reference: "Big_O_notation",
    trace: growth,
  },
  {
    id: "euclidean-gcd",
    topicSlug: "math",
    name: "Euclidean Algorithm",
    description: "Use remainders to find the greatest common divisor of two integers.",
    insight: "Replacing (a, b) with (b, a mod b) preserves the common divisors.",
    input: "252, 105",
    hint: "Two integers from −999 to 999, separated by a comma.",
    code: [
      "Set a and b to the absolute input values",
      "While b ≠ 0: (a, b) ← (b, a mod b)",
      "Return a",
    ],
    time: "O(log min(a, b))",
    space: "O(1)",
    reference: "Euclidean_algorithm",
    trace: gcd,
  },
  {
    id: "maximum-subarray",
    topicSlug: "arrays",
    name: "Maximum Subarray",
    description: "Find the highest sum over any contiguous portion of an array in one pass.",
    insight:
      "A negative running sum makes every future extension worse than starting fresh at the next position.",
    input: "-2, 3, -1, 5, -6, 2",
    hint: "1–12 integers, separated by commas.",
    code: [
      "Set endingHere and best to the first element",
      "For each next x: endingHere ← max(x, endingHere + x); best ← max(best, endingHere)",
      "Return best",
    ],
    time: "O(n)",
    space: "O(1)",
    reference: "Maximum_subarray_problem",
    trace: maxSubarray,
  },
  {
    id: "run-length-encoding",
    topicSlug: "strings",
    name: "Run-Length Encoding",
    description: "Group repeated characters and write each character beside its consecutive count.",
    insight: "Only adjacent equal characters form a run. A letter can appear in several runs.",
    input: "aaabbccccaa",
    hint: "A word of 1–14 letters from A to Z.",
    code: [
      "Start at the first character",
      "Count consecutive copies, append the character and count, then advance",
      "Return the encoded runs",
    ],
    time: "O(n)",
    space: "O(n) output",
    reference: "Run-length_encoding",
    trace: runLength,
  },
  {
    id: "hash-chains",
    topicSlug: "hashing",
    name: "Hash Collisions",
    description: "Hash keys into five buckets and follow the chains that handle collisions.",
    insight:
      "A hash selects the bucket while key equality identifies the matching entry inside it.",
    input: "7, 12, 4, 9, 17",
    hint: "1–10 integer keys, separated by commas.",
    code: [
      "Create five empty chains",
      "For each key: append it to the chain at key mod 5",
      "For lookup: compare keys inside the selected chain",
    ],
    time: "O(n) worst-case lookup",
    space: "O(n + buckets)",
    reference: "Hash_table",
    trace: hashing,
  },
  {
    id: "fixed-window-sum",
    topicSlug: "sliding-window",
    name: "Maximum Fixed-Window Sum",
    description:
      "Slide a window through an array and reuse its running sum to find the best range.",
    insight:
      "Moving one position removes exactly one element and brings in exactly one new element.",
    input: "3 | 2, 1, 5, 1, 3, 2",
    hint: "Window width | comma-separated integers.",
    code: [
      "Sum the first k values and save the best",
      "For each shift: sum ← sum − outgoing + incoming; update best",
      "Return the maximum window sum",
    ],
    time: "O(n)",
    space: "O(1)",
    reference: "Moving_average",
    trace: slidingWindow,
  },
  {
    id: "prefix-range-sum",
    topicSlug: "prefix-sum",
    name: "Range Sum with Prefixes",
    description: "Build cumulative totals and answer a range sum with one subtraction.",
    insight: "A leading zero keeps the formula valid even when a range starts at index zero.",
    input: "3, -1, 4, 2, 5 | 1, 3",
    hint: "Comma-separated integers | left, right (zero-based, inclusive).",
    code: [
      "Set prefix[0] ← 0",
      "For each index i: prefix[i + 1] ← prefix[i] + values[i]",
      "Return prefix[right + 1] − prefix[left]",
    ],
    time: "O(n) build, O(1) query",
    space: "O(n)",
    reference: "Prefix_sum",
    trace: prefixSum,
  },
  {
    id: "reverse-linked-list",
    topicSlug: "linked-lists",
    name: "Reverse a Linked List",
    description:
      "Rewire one next pointer at a time while preserving access to the rest of the list.",
    insight: "Save the current node’s original next pointer before assigning its replacement.",
    input: "2, 7, 4, 9",
    hint: "1–12 node values, separated by commas.",
    code: [
      "Set previous ← null and current ← head",
      "Save next; set current.next ← previous; advance previous and current",
      "Return previous as the new head",
    ],
    time: "O(n)",
    space: "O(1)",
    reference: "Linked_list",
    trace: reverseList,
  },
  {
    id: "factorial-stack",
    topicSlug: "recursion-backtracking",
    name: "Factorial Call Stack",
    description: "Follow recursive calls down to the base case and multiply as each call returns.",
    insight: "Each call remembers its own input while it waits for a smaller call to finish.",
    input: "5",
    hint: "An integer from 0 to 8.",
    code: [
      "For n > 0, call factorial(n − 1)",
      "For n = 0, return 1",
      "Return n × the result from the smaller call",
    ],
    time: "O(n)",
    space: "O(n)",
    reference: "Recursion_(computer_science)",
    trace: recursion,
  },
  {
    id: "min-heap-insert",
    topicSlug: "heap-priority-queue",
    name: "Insert into a Min-Heap",
    description:
      "Watch new values climb toward the root until each parent is at most its children.",
    insight:
      "Appending at the end keeps the tree complete. Only the ancestors of the new value can need swaps.",
    input: "8, 3, 6, 2, 5",
    hint: "1–10 integers to insert, separated by commas.",
    code: [
      "Append the new value at the next leaf",
      "While the parent is larger: swap and move up",
      "Read the minimum at the root",
    ],
    time: "O(log n) per insert",
    space: "O(n) heap",
    reference: "Binary_heap",
    trace: heap,
  },
  {
    id: "interval-scheduling",
    topicSlug: "greedy",
    name: "Interval Scheduling",
    description:
      "Choose a maximum set of non-overlapping intervals by sorting them by finish time.",
    insight:
      "An optimal schedule can exchange its first interval for the earliest finisher and still fit the remaining intervals.",
    input: "1:4, 2:3, 3:5, 0:6, 5:8",
    hint: "1–9 intervals in start:end form, separated by commas.",
    code: [
      "Sort intervals by finish time",
      "Accept the next interval if its start is at least the previous finish",
      "Return the accepted intervals",
    ],
    time: "O(n log n)",
    space: "O(n) output",
    reference: "Interval_scheduling",
    trace: intervals,
  },
  {
    id: "trie-lookup",
    topicSlug: "trie",
    name: "Trie Word Lookup",
    description: "Build shared prefix paths and trace a query one character at a time.",
    insight: "A prefix path can exist even when the query ends before a stored word ends.",
    input: "cat, car, cart, dog | cart",
    hint: "Up to five comma-separated words | query. Each word can have up to eight letters.",
    code: [
      "Insert each word by following or creating edges; mark its last node",
      "Walk the query from the root, stopping at a missing edge",
      "Accept only if the final node ends a word",
    ],
    time: "O(L) lookup",
    space: "O(total characters)",
    reference: "Trie",
    trace: trie,
  },
  {
    id: "count-set-bits",
    topicSlug: "bit-manipulation",
    name: "Count Set Bits",
    description: "Clear the lowest one repeatedly and count how many clears are needed.",
    insight:
      "Subtracting one flips the trailing zeroes and the lowest one. AND with the original value keeps every higher bit.",
    input: "45",
    hint: "An integer from 0 to 999.",
    code: ["Set count ← 0", "While x ≠ 0: x ← x & (x − 1); increment count", "Return count"],
    time: "O(number of set bits)",
    space: "O(1)",
    reference: "Hamming_weight",
    trace: bits,
  },
  {
    id: "spiral-matrix",
    topicSlug: "matrix",
    name: "Spiral Matrix Traversal",
    description:
      "Walk a rectangular grid clockwise, turning at a boundary or a previously visited cell.",
    insight: "Remembering visited cells keeps the traversal inside the current spiral layer.",
    input: "1, 2, 3, 4; 5, 6, 7, 8; 9, 10, 11, 12",
    hint: "Up to 4 × 4 integers. Separate columns with commas and rows with semicolons.",
    code: [
      "Start at (0, 0) and head right",
      "Visit the current cell; turn clockwise if the next cell is blocked",
      "After visiting every cell, return the order",
    ],
    time: "O(rows × columns)",
    space: "O(rows × columns)",
    reference: "Matrix_(mathematics)",
    trace: spiral,
  },
  {
    id: "kmp-prefix-table",
    topicSlug: "string-algorithms",
    name: "KMP Prefix Table",
    description:
      "Build the prefix table that lets Knuth–Morris–Pratt reuse earlier pattern matches.",
    insight: "After a mismatch, a shorter prefix can still match the suffix you already inspected.",
    input: "ababaca",
    hint: "A word of 1–14 letters from A to Z.",
    code: [
      "Set prefix[0] ← 0 and matched ← 0",
      "On mismatch, while matched > 0: matched ← prefix[matched − 1]",
      "On a match increment matched; store it in prefix[i]",
      "Return the prefix table",
    ],
    time: "O(n)",
    space: "O(n)",
    reference: "Knuth–Morris–Pratt_algorithm",
    trace: kmp,
  },
  {
    id: "fenwick-prefix-query",
    topicSlug: "segment-tree-fenwick-tree",
    name: "Fenwick Tree Prefix Query",
    description:
      "Build a binary indexed tree and jump across disjoint ranges to answer a prefix query.",
    insight:
      "The lowest set bit of an index identifies the width of the range stored at that index.",
    input: "3, 1, 4, 2, 5, 9 | 5",
    hint: "Comma-separated integers | number of elements in the prefix.",
    code: [
      "Build by adding each value at i, i + lowbit(i), and onward",
      "Sum tree[i] and move to i − lowbit(i) until i = 0",
      "Return the sum of these disjoint ranges",
    ],
    time: "O(n log n) build, O(log n) query",
    space: "O(n)",
    reference: "Fenwick_tree",
    trace: fenwick,
  },
  {
    id: "unweighted-shortest-path",
    topicSlug: "graphs-node-based",
    name: "Unweighted Shortest Paths",
    description: "Use a breadth-first queue to calculate shortest distances measured in edges.",
    insight:
      "Processing nodes in FIFO order ensures that each node is first discovered at its minimum distance.",
    input: "A-B, A-C, B-D, C-E, D-E, F-G",
    hint: "Undirected edges like A-B, separated by commas. The first node is the start.",
    code: [
      "Enqueue the start at distance zero",
      "Pop the front; discover unseen neighbors at distance + 1 and enqueue them",
      "Return distances; unreachable nodes remain unknown",
    ],
    time: "O(V + E)",
    space: "O(V + E) including adjacency",
    reference: "Breadth-first_search",
    trace: graphDistances,
  },
  {
    id: "dijkstra-shortest-path",
    topicSlug: "graphs-node-based",
    name: "Dijkstra's Shortest Path",
    description:
      "Find shortest distances in a weighted graph by repeatedly selecting the unvisited vertex with the smallest tentative distance.",
    insight:
      "Unlike BFS, Dijkstra selects the minimum tentative distance, not the next vertex in a FIFO queue. This works when all edge weights are non-negative.",
    input: "A-B:10, A-C:2, C-B:1, B-D:2, C-D:20, X-Y:3 | A",
    hint: "Weighted undirected edges in A-B:4 form, separated by commas | source vertex. Weights must be non-negative.",
    code: [
      "Set source distance to 0 and all other distances to infinity",
      "Select the unvisited vertex with the smallest finite tentative distance; stop if none remains, otherwise settle it",
      "For each unvisited neighbor, relax the edge using distance + weight",
      "Repeat from the selection step",
      "Return shortest distances; unreachable vertices remain at infinity",
    ],
    time: "O(V² + E)",
    space: "O(V + E)",
    reference: "Dijkstra%27s_algorithm",
    trace: dijkstra,
  },
].map(defineLesson);
