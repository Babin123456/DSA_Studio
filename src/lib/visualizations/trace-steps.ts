import type { TraceLane, TraceStep } from "./types.ts";

export class TraceInputError extends Error {}

export function invalid(message: string): never {
  throw new TraceInputError(message);
}

export function integers(text: string, min = 1, max = 12): number[] {
  const parts = text.split(",").map((part) => part.trim());
  const values = parts.map(Number);
  if (
    parts.length < min ||
    parts.length > max ||
    !parts.every((part, index) => /^-?\d+$/.test(part) && Math.abs(values[index]) <= 999)
  ) {
    invalid("Enter " + (min === max ? min : min + "–" + max) + " whole numbers from −999 to 999.");
  }
  return values;
}

export function word(raw: string, max = 14) {
  const value = raw.trim().toLowerCase();
  if (!/^[a-z]+$/.test(value) || value.length > max) {
    invalid("Enter a word of up to " + max + " letters from A to Z.");
  }
  return value;
}

export function fields(raw: string, count: number) {
  const parts = raw.split("|").map((part) => part.trim());
  if (parts.length !== count || parts.some((part) => !part)) {
    invalid("Enter " + count + " fields separated by |.");
  }
  return parts;
}

export function lane(
  label: string,
  values: (string | number)[],
  options: {
    active?: number[];
    complete?: number[];
    muted?: number[];
    captions?: string[];
    spatial?: TraceLane["spatial"];
  } = {},
): TraceLane {
  const { active, complete, muted, captions, spatial } = options;
  return {
    label,
    ...(spatial && { spatial }),
    cells: values.map((value, index) => ({
      value,
      caption: captions?.[index],
      tone: active?.includes(index)
        ? "active"
        : complete?.includes(index)
          ? "complete"
          : muted?.includes(index)
            ? "muted"
            : undefined,
    })),
  };
}

export function frame(
  title: string,
  message: string,
  line: number,
  lanes: TraceLane[],
  metrics: Record<string, string | number> = {},
): TraceStep {
  return {
    title,
    message,
    line,
    lanes,
    facts: Object.entries(metrics).map(([label, value]) => ({ label, value })),
  };
}

export const range = (length: number) => Array.from({ length }, (_, index) => index);

export function growth(raw: string): TraceStep[] {
  const [size] = integers(raw, 1, 1);
  if (size < 2 || size > 16) invalid("Start with an input size from 2 to 16.");
  return [size, size * 2, size * 4].map((n, index) => {
    const chart = [
      { label: "Constant", value: 1 },
      { label: "Logarithmic", value: Math.ceil(Math.log2(n)) },
      { label: "Linear", value: n },
      { label: "Quadratic", value: n * n },
    ];
    return {
      ...frame(
        ["Measure the first input", "Compare at twice the size", "Compare at four times the size"][
          index
        ],
        index === 0
          ? "Each bar represents a model operation count for the same input size. All frames use the same scale."
          : "The linear count doubles and the quadratic count quadruples. The logarithmic count adds one operation.",
        index === 0 ? 1 : 3,
        [],
        { "Input size": n, "Quadratic operations": n * n },
      ),
      chart,
    };
  });
}

export function gcd(raw: string): TraceStep[] {
  let [a, b] = integers(raw, 2, 2).map(Math.abs);
  if (a === 0 && b === 0) invalid("At least one integer must be nonzero.");
  const show = (active?: number[]) => [lane("Operands", [a, b], { active, captions: ["a", "b"] })];
  const steps = [
    frame("Start with two integers", "A common divisor also divides the remainder.", 1, show()),
  ];
  while (b !== 0) {
    const remainder = a % b;
    steps.push(
      frame(
        "Replace with the remainder",
        a + " divided by " + b + " leaves " + remainder + ".",
        2,
        show([0, 1]),
        { Remainder: remainder },
      ),
    );
    [a, b] = [b, remainder];
  }
  steps.push(
    frame(
      "Read the GCD",
      "The second operand reached zero. The first is the greatest common divisor.",
      3,
      show([0]),
      { GCD: a },
    ),
  );
  return steps;
}

export function maxSubarray(raw: string): TraceStep[] {
  const values = integers(raw);
  const show = (active: number[] = []) => [
    lane("Input array", values, { active, captions: range(values.length).map(String) }),
  ];
  let current = values[0];
  let best = current;
  let start = 0;
  let bestRange = [0, 0];
  const result = () => ({
    "Current sum": current,
    "Best sum": best,
    "Best range": bestRange.join("–"),
  });
  const steps = [
    frame(
      "Seed the best sum",
      "Use the first element so all-negative inputs still have a valid result.",
      1,
      show([0]),
      result(),
    ),
  ];
  for (const [i, value] of values.entries()) {
    if (i === 0) continue;
    const restart = current < 0;
    if (restart) start = i;
    current = restart ? value : current + value;
    if (current > best) {
      best = current;
      bestRange = [start, i];
    }
    steps.push(
      frame(
        restart ? "Start a new subarray" : "Extend the subarray",
        "Compare the best sum ending here with the best seen so far.",
        2,
        show(range(i - start + 1).map((offset) => start + offset)),
        result(),
      ),
    );
  }
  steps.push(
    frame(
      "Read the best sum",
      "The highlighted contiguous range has the largest sum.",
      3,
      show(range(bestRange[1] - bestRange[0] + 1).map((offset) => bestRange[0] + offset)),
      result(),
    ),
  );
  return steps;
}

export function runLength(raw: string): TraceStep[] {
  const chars = [...word(raw)];
  const output: string[] = [];
  const steps = [
    frame("Read the string", "A run consists of adjacent copies of the same character.", 1, [
      lane("Characters", chars),
    ]),
  ];
  for (let start = 0; start < chars.length;) {
    let end = start + 1;
    while (chars[end] === chars[start]) end++;
    const count = end - start;
    output.push(chars[start] + count);
    steps.push(
      frame(
        "Encode a run",
        "The next run contains " + count + " copies of " + chars[start] + ".",
        2,
        [
          lane("Characters", chars, { active: range(count).map((offset) => start + offset) }),
          lane("Encoded runs", output),
        ],
        { Encoded: output.join("") },
      ),
    );
    start = end;
  }
  steps.push(
    frame(
      "Return the encoding",
      "Each group records a letter and its consecutive count.",
      3,
      [lane("Encoded runs", output)],
      { Encoded: output.join("") },
    ),
  );
  return steps;
}

export function hashing(raw: string): TraceStep[] {
  const values = integers(raw, 1, 10);
  const buckets = Array.from({ length: 5 }, () => [] as number[]);
  const show = (index?: number, bucket?: number) => [
    lane("Keys", values, { active: index === undefined ? [] : [index] }),
    lane(
      "Buckets",
      buckets.map((chain) => chain.join(" → ") || "∅"),
      {
        active: bucket === undefined ? [] : [bucket],
        captions: range(buckets.length).map((n) => "Bucket " + n),
      },
    ),
  ];
  let collisions = 0;
  const steps = [
    frame(
      "Create five buckets",
      "Each bucket can hold a chain of keys with the same hash.",
      1,
      show(),
    ),
  ];
  for (const [index, value] of values.entries()) {
    const bucket = ((value % buckets.length) + buckets.length) % buckets.length;
    const collision = buckets[bucket].length > 0;
    collisions += Number(collision);
    buckets[bucket].push(value);
    steps.push(
      frame(
        collision ? "Append to a chain" : "Place the key",
        value + " hashes to bucket " + bucket + ".",
        2,
        show(index, bucket),
        { Collisions: collisions },
      ),
    );
  }
  steps.push(
    frame(
      "Inspect the chains",
      "Keys in a shared bucket remain distinct and can be compared during lookup.",
      3,
      show(),
      { Collisions: collisions },
    ),
  );
  return steps;
}

export function slidingWindow(raw: string): TraceStep[] {
  const [sizeText, valuesText] = fields(raw, 2);
  const [size] = integers(sizeText, 1, 1);
  const values = integers(valuesText);
  if (size < 1 || size > values.length) invalid("Window width must fit inside the array.");
  let sum = values.slice(0, size).reduce((total, value) => total + value, 0);
  let best = sum;
  let bestStart = 0;
  const show = (start: number) => [
    lane("Window", values, { active: range(size).map((offset) => start + offset) }),
  ];
  const steps = [
    frame("Sum the first window", "Add the first " + size + " elements.", 1, show(0), {
      "Window sum": sum,
      "Best sum": best,
    }),
  ];
  for (let start = 1; start <= values.length - size; start++) {
    const removed = values[start - 1];
    const added = values[start + size - 1];
    sum += added - removed;
    if (sum > best) {
      best = sum;
      bestStart = start;
    }
    steps.push(
      frame(
        "Move one position",
        "Remove " + removed + " and add " + added + " to reuse the previous sum.",
        2,
        show(start),
        { "Window sum": sum, "Best sum": best },
      ),
    );
  }
  steps.push(
    frame(
      "Revisit the best window",
      "Every window of the chosen size has now been considered.",
      3,
      show(bestStart),
      { "Best sum": best },
    ),
  );
  return steps;
}

export function prefixSum(raw: string): TraceStep[] {
  const [valuesText, boundsText] = fields(raw, 2);
  const values = integers(valuesText);
  const [left, right] = integers(boundsText, 2, 2);
  if (left < 0 || left > right || right >= values.length)
    invalid("Use a valid inclusive range with zero-based indices.");
  const prefix = [0];
  const show = (input: number[] = [], active: number[] = []) => [
    lane("Input", values, { active: input, captions: range(values.length).map(String) }),
    lane(
      "Prefix totals",
      range(values.length + 1).map((i) => prefix[i] ?? "—"),
      { active, captions: range(values.length + 1).map(String) },
    ),
  ];
  const steps = [
    frame(
      "Start with an empty prefix",
      "The sum of the first zero elements is zero.",
      1,
      show([], [0]),
    ),
  ];
  for (const [i, value] of values.entries()) {
    prefix.push(prefix[i] + value);
    steps.push(
      frame(
        "Extend the prefix",
        "Add element " + i + " to the previous running total.",
        2,
        show([i], [i + 1]),
      ),
    );
  }
  steps.push(
    frame(
      "Subtract the two prefixes",
      "Remove the total before the range from the total through its right edge.",
      3,
      show(
        range(right - left + 1).map((i) => left + i),
        [left, right + 1],
      ),
      { "Range sum": prefix[right + 1] - prefix[left] },
    ),
  );
  return steps;
}

export function reverseList(raw: string): TraceStep[] {
  const remaining = integers(raw);
  const reversed: number[] = [];
  const show = () => [
    lane("Reversed chain", reversed, {
      spatial: "chain",
      active: reversed.length ? [0] : [],
      captions: reversed.map((_, i) => (i === reversed.length - 1 ? "→ null" : "→ next")),
    }),
    lane("Remaining chain", remaining, {
      spatial: "chain",
      active: remaining.length ? [0] : [],
      captions: remaining.map((_, i) => (i === remaining.length - 1 ? "→ null" : "→ next")),
    }),
  ];
  const steps = [
    frame(
      "Set the previous pointer",
      "The reversed chain starts at null and the current pointer starts at the head.",
      1,
      show(),
    ),
  ];
  while (remaining.length) {
    const current = remaining.shift()!;
    reversed.unshift(current);
    steps.push(
      frame(
        "Redirect the next pointer",
        "Save the next node, then point " + current + " back into the reversed chain.",
        2,
        show(),
        { "New head": current },
      ),
    );
  }
  steps.push(
    frame("Return the new head", "The reversed chain contains every original node.", 3, show(), {
      "New head": reversed[0],
    }),
  );
  return steps;
}
