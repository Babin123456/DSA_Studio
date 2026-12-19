import type { DijkstraFrame, TraceStep } from "./types.ts";
import { parseGraphInput } from "./graph.ts";
import { fields, frame, integers, invalid, lane, range, word } from "./trace-steps.ts";

export function recursion(raw: string) {
  const [value] = integers(raw, 1, 1);
  if (value < 0 || value > 8) invalid("Use an integer from 0 to 8.");
  const stack = [value];
  const show = () => [
    lane(
      "Call stack",
      stack.map((n) => n + "!"),
      {
        spatial: "stack",
        active: [stack.length - 1],
      },
    ),
  ];
  const steps = [
    frame(
      "Call factorial",
      "The caller waits for a smaller factorial before it can multiply.",
      1,
      show(),
    ),
  ];
  while (stack[stack.length - 1] > 0) {
    const next = stack[stack.length - 1] - 1;
    stack.push(next);
    steps.push(
      frame("Push a smaller call", "The new frame takes input " + next + ".", 1, show(), {
        Depth: stack.length,
      }),
    );
  }
  let result = 1;
  steps.push(
    frame("Reach the base case", "Factorial of zero is one. The stack can now unwind.", 2, show(), {
      Return: result,
    }),
  );
  stack.pop();
  while (stack.length) {
    const next = stack.pop()!;
    result *= next;
    steps.push(
      frame("Return to the caller", "Multiply the returned result by " + next + ".", 3, show(), {
        Return: result,
      }),
    );
  }
  return steps;
}

export function heap(raw: string) {
  const values = integers(raw, 1, 10);
  const heapValues: number[] = [];
  const show = (active: number[] = []) => [
    lane("Heap storage", heapValues, {
      spatial: "heap",
      active,
      captions: heapValues.map((_, index) =>
        index === 0 ? "root" : "parent " + Math.floor((index - 1) / 2),
      ),
    }),
  ];
  const steps = [
    frame("Start with an empty min-heap", "Each parent must be at most its children.", 1, show()),
  ];
  for (const value of values) {
    let child = heapValues.push(value) - 1;
    steps.push(
      frame(
        "Append at the next leaf",
        value + " is placed at the next array position.",
        1,
        show([child]),
      ),
    );
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      if (heapValues[parent] <= heapValues[child]) break;
      [heapValues[parent], heapValues[child]] = [heapValues[child], heapValues[parent]];
      steps.push(
        frame(
          "Swap with the parent",
          "The smaller value moves up one level.",
          2,
          show([parent, child]),
        ),
      );
      child = parent;
    }
  }
  steps.push(
    frame(
      "Inspect the minimum",
      "The heap property guarantees the smallest value is at the root.",
      3,
      show([0]),
      { Minimum: heapValues[0] },
    ),
  );
  return steps;
}

export function intervals(raw: string) {
  const parts = raw.split(",");
  if (parts.length < 1 || parts.length > 9) invalid("Enter 1–9 intervals in start:end form.");
  const sorted = parts
    .map((part) => {
      const [start, end] = integers(part.replace(":", ","), 2, 2);
      if (!part.includes(":") || start >= end)
        invalid("Every interval needs a start smaller than its end.");
      return { start, end, label: start + "–" + end };
    })
    .sort((a, b) => a.end - b.end || a.start - b.start);
  const selected: number[] = [];
  const rejected: number[] = [];
  let lastEnd = -Infinity;
  const show = (active: number[] = []) => [
    lane(
      "Intervals by finish time",
      sorted.map(({ label }) => label),
      { active, complete: selected, muted: rejected },
    ),
    lane(
      "Schedule",
      selected.map((index) => sorted[index].label),
    ),
  ];
  const steps = [
    frame(
      "Sort by earliest finish",
      "An early finish leaves more time for later intervals.",
      1,
      show(),
    ),
  ];
  for (const [index, { start, end }] of sorted.entries()) {
    const fits = start >= lastEnd;
    if (fits) {
      selected.push(index);
      lastEnd = end;
    } else rejected.push(index);
    steps.push(
      frame(
        fits ? "Accept the interval" : "Skip the overlap",
        fits
          ? "This interval fits after the current selection."
          : "This interval starts before the last selected one ends.",
        2,
        show([index]),
        { Selected: selected.length },
      ),
    );
  }
  steps.push(
    frame(
      "Read the schedule",
      "The greedy schedule contains a maximum number of non-overlapping intervals.",
      3,
      show(),
      { Selected: selected.length },
    ),
  );
  return steps;
}

export function trie(raw: string) {
  const [wordsText, queryText] = fields(raw, 2);
  const entries = wordsText.split(",");
  if (entries.length > 5) invalid("Enter at most five dictionary words.");
  const words = entries.map((item) => word(item, 8));
  const query = word(queryText, 8);
  const prefixes = new Set<string>();
  const terminals = new Set<string>();
  const show = (active = "") => {
    const nodes = [...prefixes].sort();
    return [
      lane("Trie paths", nodes, {
        active: [nodes.indexOf(active)],
        captions: nodes.map((node) => (terminals.has(node) ? "word ends" : "prefix")),
      }),
      lane("Query", [...query], { active: active ? [active.length - 1] : [] }),
    ];
  };
  const steps = [
    frame("Start at the root", "Each edge consumes exactly one character.", 1, show()),
  ];
  for (const item of words) {
    for (let i = 1; i <= item.length; i++) prefixes.add(item.slice(0, i));
    terminals.add(item);
    steps.push(
      frame(
        "Insert " + item,
        "Follow existing prefixes and add the missing suffix.",
        1,
        show(item),
      ),
    );
  }
  for (let i = 1; i <= query.length; i++) {
    const prefix = query.slice(0, i);
    const exists = prefixes.has(prefix);
    steps.push(
      frame(
        exists ? "Follow " + query[i - 1] : "Missing edge",
        exists
          ? "There is a path for " + prefix + "."
          : "No inserted word starts with " + prefix + ".",
        2,
        show(prefix),
      ),
    );
    if (!exists) break;
  }
  steps.push(
    frame(
      "Check the end marker",
      "A full match requires the last node to mark a complete word.",
      3,
      show(query),
      { Result: terminals.has(query) ? "Found" : "Absent" },
    ),
  );
  return steps;
}

export function bits(raw: string) {
  let [value] = integers(raw, 1, 1);
  if (value < 0) invalid("Enter a nonnegative integer.");
  const width = Math.max(1, value.toString(2).length);
  let count = 0;
  const show = (active: number[] = []) => [
    lane("Binary", [...value.toString(2).padStart(width, "0")], {
      active,
      captions: range(width).map((i) => "2^" + (width - i - 1)),
    }),
  ];
  const steps = [
    frame(
      "Read the input bits",
      "Only positions containing a one contribute to the count.",
      1,
      show(),
      { "Set bits cleared": count },
    ),
  ];
  while (value > 0) {
    const previous = value;
    value = value & (value - 1);
    const position = width - Math.log2(previous ^ value) - 1;
    count++;
    steps.push(
      frame(
        "Clear the lowest set bit",
        previous + " & " + (previous - 1) + " leaves " + value + ".",
        2,
        show([position]),
        { "Set bits cleared": count },
      ),
    );
  }
  steps.push(
    frame("Return the bit count", "Every original one was cleared exactly once.", 3, show(), {
      "Set bits": count,
    }),
  );
  return steps;
}

export function spiral(raw: string) {
  const rows = raw.split(";").map((row) => integers(row, 1, 4));
  const columns = rows[0].length;
  if (rows.length > 4 || rows.some((row) => row.length !== columns))
    invalid("Use a rectangular matrix of up to 4 rows and 4 columns.");
  const visited = new Set<number>();
  const output: number[] = [];
  const directions = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];
  let direction = 0;
  let r = 0;
  let c = 0;
  const show = (active?: number) => [
    ...rows.map((row, index) =>
      lane("Row " + index, row, {
        spatial: "matrix-row",
        active: range(columns).filter((col) => index * columns + col === active),
        complete: range(columns).filter((col) => visited.has(index * columns + col)),
      }),
    ),
    lane("Traversal", output),
  ];
  const steps = [
    frame(
      "Start at the top left",
      "Move right until the next cell lies outside the unvisited region.",
      1,
      show(0),
    ),
  ];
  while (output.length < rows.length * columns) {
    const cell = r * columns + c;
    visited.add(cell);
    output.push(rows[r][c]);
    steps.push(
      frame(
        "Visit (" + r + ", " + c + ")",
        "Add this cell to the spiral traversal.",
        2,
        show(cell),
        { Visited: output.length },
      ),
    );
    let [dr, dc] = directions[direction];
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= rows.length || nc < 0 || nc >= columns || visited.has(nr * columns + nc)) {
      direction = (direction + 1) % directions.length;
      [dr, dc] = directions[direction];
    }
    r += dr;
    c += dc;
  }
  steps.push(
    frame("Read the spiral", "Each cell appears once in the traversal.", 3, show(), {
      Order: output.join(", "),
    }),
  );
  return steps;
}

export function kmp(raw: string) {
  const text = [...word(raw)];
  const prefix = Array<number>(text.length).fill(0);
  let matched = 0;
  const show = (index: number, length: number) => [
    lane("Pattern", text, {
      active: [index],
      complete: range(length),
      captions: range(text.length).map(String),
    }),
    lane("Prefix lengths", prefix, { active: [index] }),
  ];
  const steps = [
    frame(
      "Seed the prefix table",
      "No proper prefix can end at the first character.",
      1,
      show(0, 0),
    ),
  ];
  for (let i = 1; i < text.length; i++) {
    while (matched > 0 && text[i] !== text[matched]) {
      matched = prefix[matched - 1];
      steps.push(
        frame(
          "Fall back to a shorter prefix",
          "Reuse the previous prefix length after the mismatch.",
          2,
          show(i, matched),
          { Matched: matched },
        ),
      );
    }
    if (text[i] === text[matched]) matched++;
    prefix[i] = matched;
    steps.push(
      frame(
        "Record the prefix length",
        "Store the longest proper prefix ending here that also matches a suffix.",
        3,
        show(i, matched),
        { Matched: matched },
      ),
    );
  }
  steps.push(
    frame(
      "Return the prefix table",
      "The matcher uses these lengths to skip repeated comparisons.",
      4,
      show(-1, 0),
      { "Prefix table": prefix.join(", ") },
    ),
  );
  return steps;
}

export function fenwick(raw: string) {
  const [valuesText, countText] = fields(raw, 2);
  const values = integers(valuesText);
  const [count] = integers(countText, 1, 1);
  if (count < 1 || count > values.length) invalid("The prefix length must fit inside the array.");
  const tree = Array<number>(values.length + 1).fill(0);
  const show = (active: number[] = [], input: number[] = []) => [
    lane("Input", values, { active: input }),
    lane("Fenwick tree", tree.slice(1), {
      active: active.map((i) => i - 1),
      captions: values.map((_, i) => "Index " + (i + 1)),
    }),
  ];
  const steps = [
    frame(
      "Create the tree",
      "Index each tree entry from one. Its lowest set bit gives the size of the range it stores.",
      1,
      show(),
    ),
  ];
  for (const [i, value] of values.entries()) {
    const touched: number[] = [];
    for (let entry = i + 1; entry <= values.length; entry += entry & -entry) {
      tree[entry] += value;
      touched.push(entry);
    }
    steps.push(
      frame(
        "Update covering ranges",
        "Add " + value + " to tree positions that cover input " + (i + 1) + ".",
        1,
        show(touched, [i]),
      ),
    );
  }
  let sum = 0;
  for (let i = count; i > 0; i -= i & -i) {
    sum += tree[i];
    steps.push(
      frame(
        "Read a prefix segment",
        "Add tree[" + i + "] and clear the lowest set bit to move to the preceding segment.",
        2,
        show([i]),
        { "Running sum": sum },
      ),
    );
  }
  steps.push(
    frame(
      "Return the prefix sum",
      "The segments cover the requested prefix exactly once.",
      3,
      show([], range(count)),
      { "Prefix sum": sum },
    ),
  );
  return steps;
}

export function graphDistances(raw: string) {
  const parsed = parseGraphInput(raw);
  if (!parsed.ok) invalid(parsed.error);
  const { edges, start } = parsed.input;
  const neighbors = new Map<string, string[]>([[start, []]]);
  for (const [from, to] of edges) {
    if (!neighbors.has(from)) neighbors.set(from, []);
    if (!neighbors.has(to)) neighbors.set(to, []);
    neighbors.get(from)!.push(to);
    neighbors.get(to)!.push(from);
  }
  const vertices = [...neighbors.keys()];
  const distances = new Map([[start, 0]]);
  const queue = [start];
  let head = 0;
  const show = (active?: string) => [
    lane(
      "Undirected edges",
      edges.map(([from, to]) => from + "—" + to),
    ),
    lane(
      "Distance from " + start,
      vertices.map((node) => distances.get(node) ?? "∞"),
      { active: active ? [vertices.indexOf(active)] : [], captions: vertices },
    ),
    lane("Queue", queue.slice(head), { active: [0] }),
  ];
  const steps = [
    frame(
      "Enqueue the start node",
      "Its distance is zero; all other distances are unknown.",
      1,
      show(start),
      { Discovered: distances.size },
    ),
  ];
  while (head < queue.length) {
    const current = queue[head++];
    const distance = distances.get(current)!;
    for (const neighbor of neighbors.get(current)!) {
      if (distances.has(neighbor)) continue;
      distances.set(neighbor, distance + 1);
      queue.push(neighbor);
    }
    steps.push(
      frame(
        "Expand node " + current,
        "Any newly discovered neighbor is one edge farther from the start.",
        2,
        show(current),
        { Discovered: distances.size },
      ),
    );
  }
  steps.push(
    frame("Read the distances", "Unreachable nodes still show infinity.", 3, show(), {
      Reached: distances.size,
    }),
  );
  return steps;
}

export function dijkstra(raw: string) {
  const parts = raw.split("|");

  if (parts.length !== 2) {
    invalid("Use weighted edges like A-B:4, A-C:2 | A.");
  }

  const sourceInput = parts[1].trim();

  if (!/^[A-Za-z]$/.test(sourceInput)) {
    invalid("The source must be a single letter from A to Z.");
  }

  const source = sourceInput.toUpperCase();
  const edgeParts = parts[0].split(",");

  if (edgeParts.length < 1 || edgeParts.length > 15) {
    invalid("Use between 1 and 15 weighted edges.");
  }

  const edges: [string, string, number][] = [];
  const seen = new Set<string>();
  const adjacency = new Map<string, [string, number][]>();

  for (const part of edgeParts) {
    const match = part.trim().match(/^([A-Za-z])\s*-\s*([A-Za-z])\s*:\s*(-?\d+)$/);

    if (!match) {
      invalid("Use weighted edges in the form A-B:4.");
    }

    const [, fromInput, toInput, weightText] = match;
    const from = fromInput.toUpperCase();
    const to = toInput.toUpperCase();
    const weight = Number(weightText);

    if (!Number.isSafeInteger(weight)) {
      invalid("Edge weights must be valid integers.");
    }

    if (weight < 0) {
      invalid("Negative edge weights are not allowed.");
    }

    if (weight > 999) {
      invalid("Edge weights must be at most 999.");
    }

    if (from === to) {
      invalid("Self-loops are not allowed.");
    }

    const key = [from, to].sort().join("-");

    if (seen.has(key)) {
      invalid("Duplicate edges are not allowed.");
    }

    seen.add(key);
    edges.push([from, to, weight]);

    if (!adjacency.has(from)) adjacency.set(from, []);
    if (!adjacency.has(to)) adjacency.set(to, []);

    adjacency.get(from)!.push([to, weight]);
    adjacency.get(to)!.push([from, weight]);
  }

  if (!adjacency.has(source)) {
    invalid("The source must be a vertex in the graph.");
  }

  if (adjacency.size > 12) {
    invalid("Use at most 12 vertices.");
  }

  const vertices = [...adjacency.keys()].sort();
  const distances = new Map(vertices.map((node) => [node, Infinity]));
  const visited = new Set<string>();
  const predecessors = new Map<string, string>();
  const graph = { source, vertices, edges };

  function snapshot(
    step: TraceStep,
    phase: DijkstraFrame["phase"],
    selected?: string,
    edge?: DijkstraFrame["edge"],
  ): TraceStep {
    return {
      ...step,
      dijkstra: {
        graph,
        phase,
        distances: Object.fromEntries(
          vertices.map((vertex) => {
            const distance = distances.get(vertex)!;
            return [vertex, Number.isFinite(distance) ? distance : null];
          }),
        ),
        predecessors: Object.fromEntries(predecessors),
        settled: [...visited],
        selected,
        edge,
      },
    };
  }

  distances.set(source, 0);

  const show = (selected?: string, currentEdge?: string) => {
    const activeEdgeIndex = currentEdge
      ? edges.findIndex(
          ([from, to]) => currentEdge === `${from}-${to}` || currentEdge === `${to}-${from}`,
        )
      : -1;

    return [
      lane(
        "Weighted edges",
        edges.map(([from, to, weight]) => `${from}—${to}: ${weight}`),
        {
          active: activeEdgeIndex >= 0 ? [activeEdgeIndex] : [],
        },
      ),

      lane(
        "Tentative distances from " + source,
        vertices.map((node) => (distances.get(node) === Infinity ? "∞" : distances.get(node)!)),
        {
          active: selected ? [vertices.indexOf(selected)] : [],
          captions: vertices,
        },
      ),

      lane("Selected / settled", [...visited].sort()),
    ];
  };

  const steps = [
    snapshot(
      frame(
        "Initialize tentative distances",
        "Set the source to zero. Every other vertex starts at infinity.",
        1,
        show(),
        {
          Source: source,
          "Selected vertex": "None",
        },
      ),
      "start",
    ),
  ];

  while (visited.size < vertices.length) {
    let selected: string | undefined;
    let minimum = Infinity;

    // Select the unvisited vertex with the smallest tentative distance.
    for (const node of vertices) {
      const distance = distances.get(node)!;

      if (!visited.has(node) && distance < minimum) {
        minimum = distance;
        selected = node;
      }
    }

    // No more reachable vertices remain.
    if (selected === undefined) break;

    // Settle the selected vertex before relaxing its edges.
    visited.add(selected);

    steps.push(
      snapshot(
        frame(
          "Select and settle " + selected,
          "Choose the unvisited vertex with the smallest finite tentative distance (" +
            minimum +
            ") and settle it before relaxing its edges.",
          2,
          show(selected),
          {
            "Selected vertex": selected,
            Distance: minimum,
          },
        ),
        "settle",
        selected,
      ),
    );

    // Relax every edge from the selected vertex.
    for (const [neighbor, weight] of adjacency.get(selected)!) {
      if (visited.has(neighbor)) continue;

      const candidate = minimum + weight;
      const previous = distances.get(neighbor)!;
      const updated = candidate < previous;

      if (updated) {
        distances.set(neighbor, candidate);
        predecessors.set(neighbor, selected);
      }

      steps.push(
        snapshot(
          frame(
            updated ? "Relax edge " + selected + "—" + neighbor : "Keep distance to " + neighbor,
            updated
              ? `The route through ${selected} costs ${minimum} + ${weight} = ${candidate}, improving ${previous === Infinity ? "∞" : previous}.`
              : `The route through ${selected} costs ${candidate}, which does not improve ${previous}.`,
            3,
            show(selected, `${selected}-${neighbor}`),
            {
              "Selected vertex": selected,
              "Current edge": `${selected}-${neighbor}`,
              "Edge weight": weight,
              Candidate: candidate,
              "Previous distance": previous === Infinity ? "∞" : previous,
              Updated: updated ? "Yes" : "No",
            },
          ),
          "check",
          selected,
          {
            from: selected,
            to: neighbor,
            weight,
            fromDistance: minimum,
            previous: Number.isFinite(previous) ? previous : null,
            candidate,
            improved: updated,
          },
        ),
      );
    }
  }

  steps.push(
    snapshot(
      frame(
        "Final shortest distances",
        "All reachable vertices are settled. Unreachable vertices remain at infinity.",
        5,
        show(),
        Object.fromEntries(
          vertices.map((node) => [
            "Distance to " + node,
            distances.get(node) === Infinity ? "∞" : distances.get(node)!,
          ]),
        ),
      ),
      "done",
    ),
  );

  return steps;
}
