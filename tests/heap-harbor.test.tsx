import { describe, expect, it } from "vitest";
import {
  ROUNDS,
  createGame,
  dispatchRoot,
  heapPriorities,
  isMinHeap,
  placeWaiting,
  startRound,
  trySwap,
  type HarborState,
} from "@/components/arcade/heap-harbor/engine";

function insertAll(state: HarborState): HarborState {
  let current = state;
  while (current.waiting) {
    current = placeWaiting(current);
    while (!isMinHeap(current.heap)) {
      const child = current.heap.findIndex(
        (boat, index) =>
          index > 0 && current.heap[Math.floor((index - 1) / 2)].priority > boat.priority,
      );
      if (child < 0) break;
      current = trySwap(current, child, Math.floor((child - 1) / 2));
    }
  }
  return current;
}

describe("Heap Harbor engine", () => {
  it("starts the untimed practice round with the first arrival waiting", () => {
    const game = createGame();
    expect(ROUNDS[0].tutorial).toBe(true);
    expect(game.phase).toBe("place");
    expect(game.waiting?.priority).toBe(4);
    expect(game.heap).toEqual([]);
    expect(game.message).toMatch(/Take your time/i);
    expect(game.message).toMatch(/berth 0 is the root/i);
  });

  it("records heap state after insertion and bubble-up", () => {
    let state = startRound(1);
    expect(state.waiting?.priority).toBe(6);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([6]);
    expect(isMinHeap(state.heap)).toBe(true);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([6, 4]);
    expect(isMinHeap(state.heap)).toBe(false);

    const blocked = trySwap(state, 0, 1);
    expect(heapPriorities(blocked.heap)).toEqual([4, 6]);
    expect(blocked.tone).toBe("good");
    expect(blocked.message).toMatch(/That swap is allowed/);

    state = insertAll(startRound(1));
    expect(heapPriorities(state.heap)).toEqual([2, 4, 8, 6, 5]);
    expect(isMinHeap(state.heap)).toBe(true);
    expect(state.phase).toBe("complete");
  });

  it("records heap state after extraction and sift-down", () => {
    let state = startRound(2);
    expect(heapPriorities(state.heap)).toEqual([1, 3, 2, 7, 4]);
    expect(state.phase).toBe("dispatch");

    state = dispatchRoot(state);
    expect(state.dispatched.map((boat) => boat.priority)).toEqual([1]);
    expect(heapPriorities(state.heap)).toEqual([4, 3, 2, 7]);
    expect(isMinHeap(state.heap)).toBe(false);

    const illegal = trySwap(state, 1, 2);
    expect(illegal.tone).toBe("warn");
    expect(illegal.message).toMatch(/not a parent and child/);
    expect(heapPriorities(illegal.heap)).toEqual([4, 3, 2, 7]);

    state = trySwap(state, 0, 2);
    expect(heapPriorities(state.heap)).toEqual([2, 3, 4, 7]);
    expect(isMinHeap(state.heap)).toBe(true);

    state = dispatchRoot(state);
    expect(state.dispatched.map((boat) => boat.priority)).toEqual([1, 2]);
    expect(heapPriorities(state.heap)).toEqual([7, 3, 4]);
    state = trySwap(state, 0, 1);
    expect(heapPriorities(state.heap)).toEqual([3, 7, 4]);

    state = dispatchRoot(state);
    expect(state.dispatched.map((boat) => boat.priority)).toEqual([1, 2, 3]);
    expect(heapPriorities(state.heap)).toEqual([4, 7]);
    expect(isMinHeap(state.heap)).toBe(true);
    expect(state.phase).toBe("complete");
  });

  it("keeps tied priorities legal when parent equals child", () => {
    let state = startRound(3);
    state = placeWaiting(state);
    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([3, 5]);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([3, 5, 3]);
    expect(isMinHeap(state.heap)).toBe(true);
    expect(state.waiting?.priority).toBe(1);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([3, 5, 3, 1]);
    state = trySwap(state, 3, 1);
    expect(heapPriorities(state.heap)).toEqual([3, 1, 3, 5]);
    state = trySwap(state, 1, 0);
    expect(heapPriorities(state.heap)).toEqual([1, 3, 3, 5]);
    expect(isMinHeap(state.heap)).toBe(true);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([1, 3, 3, 5, 3]);
    expect(isMinHeap(state.heap)).toBe(true);

    const tiedSwap = trySwap(state, 1, 2);
    expect(tiedSwap.tone).toBe("warn");
    expect(tiedSwap.message).toMatch(/not a parent and child/);

    const equalParentChild = trySwap(state, 0, 1);
    expect(equalParentChild.tone).toBe("warn");
    expect(equalParentChild.message).toMatch(
      /parent boat needs a priority that is smaller or the same/,
    );
    expect(heapPriorities(equalParentChild.heap)).toEqual([1, 3, 3, 5, 3]);

    state = dispatchRoot(state);
    expect(state.dispatched[0].priority).toBe(1);
    expect(heapPriorities(state.heap)).toEqual([3, 3, 3, 5]);
    expect(isMinHeap(state.heap)).toBe(true);
    expect(state.phase).toBe("complete");
  });

  it("plays the mixed night tide with insertion, dispatch and a tied arrival", () => {
    let state = startRound(4);
    expect(ROUNDS[4].id).toBe("night");
    state = placeWaiting(state);
    state = placeWaiting(state);
    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([4, 6, 2]);
    state = trySwap(state, 2, 0);
    expect(heapPriorities(state.heap)).toEqual([2, 6, 4]);
    expect(isMinHeap(state.heap)).toBe(true);

    state = dispatchRoot(state);
    expect(state.dispatched.map((boat) => boat.priority)).toEqual([2]);
    expect(heapPriorities(state.heap)).toEqual([4, 6]);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([4, 6, 4]);
    expect(isMinHeap(state.heap)).toBe(true);

    state = placeWaiting(state);
    expect(heapPriorities(state.heap)).toEqual([4, 6, 4, 1]);
    state = trySwap(state, 3, 1);
    state = trySwap(state, 1, 0);
    expect(heapPriorities(state.heap)).toEqual([1, 4, 4, 6]);
    expect(isMinHeap(state.heap)).toBe(true);

    state = dispatchRoot(state);
    expect(state.dispatched.map((boat) => boat.priority)).toEqual([2, 1]);
    expect(heapPriorities(state.heap)).toEqual([6, 4, 4]);
    state = trySwap(state, 0, 1);
    expect(heapPriorities(state.heap)).toEqual([4, 6, 4]);
    expect(isMinHeap(state.heap)).toBe(true);
    expect(state.phase).toBe("complete");
  });
});
