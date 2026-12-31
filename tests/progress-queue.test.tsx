import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createOfflineQueue, getQueuePrefix } from "../src/lib/progress/offline-queue";

const USER_A = "00000000-0000-4000-8000-000000000064";

const USER_B = "00000000-0000-4000-8000-000000000065";

const GUEST_KEY = "dsa-sheet-progress-v1";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("persistent progress queue", () => {
  it("persists a progress patch", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueuePatch("two-sum", { completed: true });

    expect(operation).toMatchObject({
      kind: "patch",
      expectedUserId: USER_A,
      problemId: "two-sum",
      patch: { completed: true },
    });

    expect(queue.read()).toEqual([operation]);

    expect(queue.hasPending()).toBe(true);
  });

  it("preserves false, empty notes and null values", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueuePatch("two-sum", {
      completed: false,
      bookmarked: false,
      notes: "",
      whiteboard: JSON.stringify([
        { tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] },
      ]),
      completedAt: null,
    });

    expect(queue.read()).toEqual([operation]);
  });

  it("restores pending changes after reload", () => {
    const original = createOfflineQueue(USER_A, localStorage);

    const operation = original.enqueuePatch("two-sum", { notes: "Offline notes" });

    const restored = createOfflineQueue(USER_A, localStorage);

    expect(restored.read()).toEqual([operation]);
  });

  it("isolates queues belonging to different users", () => {
    const queueA = createOfflineQueue(USER_A, localStorage);

    const queueB = createOfflineQueue(USER_B, localStorage);

    const operationA = queueA.enqueuePatch("two-sum", { notes: "User A private notes" });

    const operationB = queueB.enqueuePatch("two-sum", { notes: "User B private notes" });

    expect(queueA.read()).toEqual([operationA]);

    expect(queueB.read()).toEqual([operationB]);
  });

  it("does not modify existing guest progress", () => {
    const guestProgress = JSON.stringify({
      "two-sum": { completed: true },
    });

    localStorage.setItem(GUEST_KEY, guestProgress);

    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueueReset();

    queue.acknowledge(operation.id);

    expect(localStorage.getItem(GUEST_KEY)).toBe(guestProgress);
  });

  it("preserves operations from multiple queue instances", () => {
    const tabA = createOfflineQueue(USER_A, localStorage);

    const tabB = createOfflineQueue(USER_A, localStorage);

    const first = tabA.enqueuePatch("two-sum", { completed: true });

    const second = tabB.enqueuePatch("two-sum", { bookmarked: true });

    expect(tabA.read()).toEqual([first, second]);

    expect(tabB.read()).toEqual([first, second]);
  });

  it("preserves ordering within the same millisecond", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);

    const queue = createOfflineQueue(USER_A, localStorage);

    const first = queue.enqueuePatch("two-sum", { completed: true });

    const second = queue.enqueuePatch("two-sum", { completed: false });

    expect(second.sequence).toBeGreaterThan(first.sequence);

    expect(queue.read()).toEqual([first, second]);
  });

  it("preserves the reset boundary", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const first = queue.enqueuePatch("two-sum", { completed: true });

    const reset = queue.enqueueReset();

    const last = queue.enqueuePatch("linked-list", { completed: true });

    expect(queue.read()).toEqual([first, reset, last]);
  });

  it("acknowledges only the specified operation", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const first = queue.enqueuePatch("two-sum", { completed: true });

    const second = queue.enqueuePatch("binary-search", { bookmarked: true });

    queue.acknowledge(first.id);

    expect(queue.read()).toEqual([second]);

    queue.acknowledge(second.id);

    expect(queue.hasPending()).toBe(false);
  });

  it("cannot acknowledge another user's operation", () => {
    const queueA = createOfflineQueue(USER_A, localStorage);

    const queueB = createOfflineQueue(USER_B, localStorage);

    const operation = queueB.enqueueReset();

    queueA.acknowledge(operation.id);

    expect(queueB.read()).toEqual([operation]);
  });

  it("rejects empty patches without writing storage", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    expect(() => queue.enqueuePatch("two-sum", {})).toThrow();

    expect(queue.hasPending()).toBe(false);
  });

  it("rejects corrupted queue entries without deleting them", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueueReset();

    const key = `${getQueuePrefix(USER_A)}${operation.id}`;

    localStorage.setItem(key, "{invalid-json");

    expect(() => queue.read()).toThrow();

    expect(localStorage.getItem(key)).toBe("{invalid-json");
  });

  it("rejects an operation stored under the wrong account", () => {
    const queueA = createOfflineQueue(USER_A, localStorage);

    const queueB = createOfflineQueue(USER_B, localStorage);

    const operation = queueB.enqueueReset();

    localStorage.setItem(`${getQueuePrefix(USER_A)}${operation.id}`, JSON.stringify(operation));

    expect(() => queueA.read()).toThrow("Invalid progress queue ownership.");
  });

  it("reports persistence failure instead of false success", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage is full", "QuotaExceededError");
    });

    expect(() =>
      queue.enqueuePatch("two-sum", {
        completed: true,
      }),
    ).toThrow("Storage is full");

    expect(queue.hasPending()).toBe(false);
  });

  it("retains the operation if acknowledgement fails", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueueReset();

    vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
      throw new Error("Storage unavailable");
    });

    expect(() => queue.acknowledge(operation.id)).toThrow("Storage unavailable");

    expect(queue.read()).toEqual([operation]);
  });
  it("rejects invalid Unicode notes before enqueueing", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    expect(() =>
      queue.enqueuePatch("two-sum", {
        notes: "\uD83D",
      }),
    ).toThrow();

    expect(() =>
      queue.enqueuePatch("two-sum", {
        notes: "\uDE80",
      }),
    ).toThrow();

    expect(queue.read()).toHaveLength(0);

    const operation = queue.enqueuePatch("two-sum", {
      bookmarked: true,
    });

    expect(queue.read()).toEqual([operation]);
  });

  it("persists notes containing valid Unicode pairs", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueuePatch("two-sum", {
      notes: "Completed 🚀",
    });

    expect(queue.read()).toEqual([operation]);
  });

  it("rejects unsupported timestamp offsets before enqueueing", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    expect(() =>
      queue.enqueuePatch("two-sum", {
        completedAt: "2026-12-05T10:00:00+16:00",
      }),
    ).toThrow();

    expect(() =>
      queue.enqueuePatch("two-sum", {
        lastRevisedAt: "2026-12-05T10:00:00-16:00",
      }),
    ).toThrow();

    expect(queue.read()).toHaveLength(0);

    // A rejected timestamp must not block later edits.
    const operation = queue.enqueuePatch("two-sum", {
      bookmarked: true,
    });

    expect(queue.read()).toEqual([operation]);
  });

  it("persists timestamps with supported timezone offsets", () => {
    const queue = createOfflineQueue(USER_A, localStorage);

    const operation = queue.enqueuePatch("two-sum", {
      completed: true,
      completedAt: "2026-12-05T10:00:00+05:30",
      lastRevisedAt: null,
    });

    expect(queue.read()).toEqual([operation]);
  });
});
