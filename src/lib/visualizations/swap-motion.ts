import type { SortingStep } from "./types";

export function getSwapPair(before: SortingStep, after: SortingStep): [number, number] | null {
  if (!after.swapped || !after.comparing || before.array.length !== after.array.length) {
    return null;
  }

  const [left, right] = after.comparing;
  if (
    before.array[left] === before.array[right] ||
    !after.array.every((value, index) => {
      const source = index === left ? right : index === right ? left : index;
      return value === before.array[source];
    })
  ) {
    return null;
  }
  return [left, right];
}
