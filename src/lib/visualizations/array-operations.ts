import { frame, integers, invalid, lane, range } from "./trace-steps.ts";
import type { TraceStep } from "./types.ts";

export const ARRAY_OPERATIONS_ID = "array-operations";
export const ARRAY_OPERATION_OPTIONS = [
  { id: "access", label: "Access", index: true, value: false },
  { id: "update", label: "Update", index: true, value: true },
  { id: "insert", label: "Insert", index: true, value: true },
  { id: "append", label: "Append", index: false, value: true },
  { id: "delete", label: "Delete", index: true, value: false },
  { id: "pop", label: "Pop", index: false, value: false },
  { id: "search", label: "Search", index: false, value: true },
  { id: "traverse", label: "Traverse", index: false, value: false },
  { id: "swap", label: "Swap", index: true, value: false },
  { id: "reverse", label: "Reverse", index: false, value: false },
] as const;

export const ARRAY_OPERATION_CODE = [
  "Read the array and choose an operation",
  "Access or update the slot at index i",
  "For insertion, shift slots right and write the value",
  "For deletion, shift slots left and remove the last slot",
  "For search or traversal, visit slots from left to right",
  "For swap or reverse, exchange a pair of slots",
  "Return the result",
];

export function traceArrayOperation(raw: string) {
  const [list = "", name = "", first = "", second = "", ...extra] = raw
    .split("|")
    .map((s) => s.trim());
  const operation = ARRAY_OPERATION_OPTIONS.find(({ id }) => id === name);
  if (!operation || extra.length) invalid("Choose an array operation and its arguments.");
  const array: (number | string)[] = list ? integers(list, 1, 12) : [];
  const remaining = Math.max(0, array.length - 1);
  const inserts = name === "insert" || name === "append";
  if (inserts && array.length === 12)
    invalid("Use at most 12 slots. Remove a value before inserting.");
  if (!array.length && !inserts && name !== "search" && name !== "traverse" && name !== "reverse") {
    invalid("This operation needs at least one array value.");
  }
  const readIndex = (text: string, max: number) => {
    const [index] = integers(text, 1, 1);
    if (index < 0 || index > max) invalid("Use an index from 0 to " + max + ".");
    return index;
  };
  const index = operation.index
    ? readIndex(first, name === "insert" ? array.length : remaining)
    : remaining;
  const value = operation.value ? integers(operation.index ? second : first, 1, 1)[0] : 0;
  const otherIndex = name === "swap" ? readIndex(second, remaining) : undefined;
  const inputParts = [array.join(", "), operation.id];
  if (operation.index) inputParts.push(String(index));
  if (operation.value) inputParts.push(String(value));
  if (otherIndex !== undefined) inputParts.push(String(otherIndex));
  const inputText = inputParts.join(" | ");
  const steps: TraceStep[] = [];
  let actions = 0;
  let result = "";
  let selected: number[] = [];
  const snapshot = (
    title: string,
    message: string,
    line: number,
    active: number[] = [],
    complete: number[] = [],
  ) => {
    steps.push(
      frame(
        title,
        message,
        line,
        [
          lane("Array slots", array, {
            active,
            complete,
            captions: range(array.length).map((i) => String(i)),
          }),
        ],
        { Length: array.length, Actions: actions },
      ),
    );
  };
  const step = (title: string, message: string, line: number, active: number[] = []) => {
    actions++;
    snapshot(title, message, line, active);
  };
  snapshot(
    "Starting array",
    "Choose a step or press Play to run " + operation.label.toLowerCase() + ".",
    1,
  );

  switch (operation.id) {
    case "access":
      result = "Index " + index + " contains " + array[index] + ".";
      selected = [index];
      step("Read a slot", result, 2, selected);
      break;
    case "update": {
      const before = array[index];
      array[index] = value;
      selected = [index];
      result = "Replaced " + before + " with " + value + " at index " + index + ".";
      step("Write a slot", result, 2, selected);
      break;
    }
    case "insert":
    case "append": {
      const slot = operation.id === "append" ? array.length : index;
      array.push("—");
      for (let i = array.length - 1; i > slot; i--) {
        array[i] = array[i - 1];
        array[i - 1] = "—";
        step("Shift right", "Move index " + (i - 1) + " to " + i + ".", 3, [i - 1, i]);
      }
      array[slot] = value;
      selected = [slot];
      result = "Inserted " + value + " at index " + slot + ".";
      step("Place the new value", result, 3, selected);
      break;
    }
    case "delete":
    case "pop": {
      const removed = array[index];
      if (index < remaining) {
        array[index] = "—";
        snapshot("Open a slot", "Mark index " + index + " for removal.", 4, [index]);
      }
      for (let i = index; i < remaining; i++) {
        array[i] = array[i + 1];
        array[i + 1] = "—";
        step("Shift left", "Move index " + (i + 1) + " to " + i + ".", 4, [i, i + 1]);
      }
      array.pop();
      result = "Removed " + removed + " from index " + index + ".";
      step("Remove the tail slot", result, 4);
      break;
    }
    case "search":
    case "traverse":
      for (let i = 0; i < array.length; i++) {
        step(
          "Visit index " + i,
          "Read " + array[i] + (name === "search" ? " and compare with " + value + "." : "."),
          5,
          [i],
        );
        if (name === "search" && array[i] === value) {
          selected = [i];
          break;
        }
      }
      result =
        name === "traverse"
          ? "Visited " + array.length + " slots."
          : selected.length
            ? "Found " + value + " at index " + selected[0] + "."
            : value + " was not found.";
      break;
    case "swap":
    case "reverse": {
      const swap = (left: number, right: number) => {
        [array[left], array[right]] = [array[right], array[left]];
        step("Exchange two slots", "Swap index " + left + " with " + right + ".", 6, [left, right]);
      };
      if (otherIndex !== undefined) {
        swap(index, otherIndex);
        selected = [index, otherIndex];
        result = "Exchanged indices " + index + " and " + otherIndex + ".";
      } else {
        for (let i = 0; i < Math.floor(array.length / 2); i++) swap(i, remaining - i);
        result = "Reversed " + array.length + " slots.";
      }
      break;
    }
  }

  snapshot("Result", result, 7, [], selected);
  return { steps, values: array as number[], inputText };
}
