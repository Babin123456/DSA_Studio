import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createProgressCache, getCacheKey } from "../src/lib/progress/progress-cache";

import { createProgressStorage } from "../src/lib/progress/progress-storage";

import { createOfflineQueue } from "../src/lib/progress/offline-queue";

import type { ProgressEntry } from "../src/lib/progress-store";

const USER_A = "00000000-0000-4000-8000-000000000064";

const USER_B = "00000000-0000-4000-8000-000000000065";

const GUEST_KEY = "dsa-sheet-progress-v1";

function entry(patch: Partial<ProgressEntry> = {}): ProgressEntry {
  return {
    completed: false,
    bookmarked: false,
    needsRevision: false,
    notes: "",
    whiteboard: "",
    completedAt: null,
    lastRevisedAt: null,
    ...patch,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("account-specific progress cache", () => {
  it("restores confirmed progress after reload", () => {
    const cache = createProgressCache(USER_A, localStorage);

    cache.write({
      "two-sum": entry({
        completed: true,
        notes: "Hash map solution",
        whiteboard: JSON.stringify([
          { tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] },
        ]),
      }),
    });

    const restored = createProgressCache(USER_A, localStorage);

    expect(restored.read()?.progress["two-sum"]).toEqual(
      entry({
        completed: true,
        notes: "Hash map solution",
        whiteboard: JSON.stringify([
          { tool: "pen", color: "#1d4ed8", size: 3, points: [[100, 200]] },
        ]),
      }),
    );

    expect(restored.read()?.savedAt).toBeTruthy();
  });

  it("isolates accounts and preserves guest progress", () => {
    localStorage.setItem(GUEST_KEY, "existing-guest-progress");

    const cacheA = createProgressCache(USER_A, localStorage);

    const cacheB = createProgressCache(USER_B, localStorage);

    cacheA.write({
      "two-sum": entry({
        notes: "User A notes",
      }),
    });

    cacheB.write({
      "two-sum": entry({
        notes: "User B notes",
      }),
    });

    expect(cacheA.read()?.progress["two-sum"].notes).toBe("User A notes");

    expect(cacheB.read()?.progress["two-sum"].notes).toBe("User B notes");

    cacheA.clear();

    expect(cacheA.read()).toBeNull();

    expect(cacheB.read()).not.toBeNull();

    expect(localStorage.getItem(GUEST_KEY)).toBe("existing-guest-progress");
  });

  it("rejects corrupted cached progress", () => {
    localStorage.setItem(getCacheKey(USER_A), "{invalid-json");

    const cache = createProgressCache(USER_A, localStorage);

    expect(() => cache.read()).toThrow();
  });

  it("rejects data stored under the wrong account", () => {
    const cacheB = createProgressCache(USER_B, localStorage);

    cacheB.write({
      "two-sum": entry({
        notes: "Private notes",
      }),
    });

    const raw = localStorage.getItem(getCacheKey(USER_B));

    localStorage.setItem(getCacheKey(USER_A), raw!);

    const cacheA = createProgressCache(USER_A, localStorage);

    expect(() => cacheA.read()).toThrow("Progress cache account mismatch.");
  });

  it("handles special problem IDs without prototype mutation", () => {
    const cache = createProgressCache(USER_A, localStorage);

    const progress = {
      ["__proto__"]: entry({
        completed: true,
      }),
    };

    cache.write(progress);

    const restored = cache.read()!.progress;

    expect(Object.getPrototypeOf(restored)).toBeNull();

    expect(restored["__proto__"].completed).toBe(true);
  });
});

describe("progress storage fallback", () => {
  it("persists operations when storage is available", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    const operation = queue.enqueuePatch("two-sum", { completed: true });

    const restored = createOfflineQueue(USER_A, localStorage);

    expect(restored.read()).toEqual([operation]);

    expect(fallback.hasVolatileData()).toBe(false);
  });

  it("supports temporary storage when localStorage is unavailable", () => {
    const fallback = createProgressStorage(USER_A, null);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    const operation = queue.enqueuePatch("two-sum", { notes: "Temporary notes" });

    expect(fallback.isMemoryOnly()).toBe(true);

    expect(fallback.hasVolatileData()).toBe(true);

    expect(queue.read()).toEqual([operation]);

    queue.acknowledge(operation.id);

    expect(queue.hasPending()).toBe(false);

    expect(fallback.hasVolatileData()).toBe(false);
  });

  it("retains operations when storage quota is exceeded", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });

    const operation = queue.enqueuePatch("two-sum", { completed: true });

    expect(queue.read()).toEqual([operation]);

    expect(fallback.hasVolatileData()).toBe(true);
  });

  it("persists temporary operations when storage recovers", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    const spy = vi.spyOn(Storage.prototype, "setItem");

    spy.mockImplementationOnce(() => {
      throw new Error("Storage unavailable");
    });

    const operation = queue.enqueuePatch("two-sum", { bookmarked: true });

    expect(fallback.hasVolatileData()).toBe(true);

    spy.mockRestore();

    expect(fallback.flushVolatile()).toBe(true);

    expect(fallback.hasVolatileData()).toBe(false);

    const restored = createOfflineQueue(USER_A, localStorage);

    expect(restored.read()).toEqual([operation]);
  });

  it("retains durable operations if acknowledgement fails", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    const operation = queue.enqueueReset();

    vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
      throw new Error("Storage unavailable");
    });

    expect(() => queue.acknowledge(operation.id)).toThrow("Storage unavailable");

    expect(queue.read()).toEqual([operation]);
  });

  it("does not treat unreadable persistent storage as an empty queue", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    queue.enqueuePatch("two-sum", { completed: true });

    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });

    expect(() => queue.read()).toThrow("Storage unavailable");
  });
  it("does not persist later operations ahead of volatile predecessors", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    const otherTab = createOfflineQueue(USER_A, localStorage);

    const storageSpy = vi.spyOn(Storage.prototype, "setItem");

    storageSpy.mockImplementation(() => {
      throw new Error("Storage unavailable");
    });

    const first = queue.enqueuePatch("two-sum", {
      notes: "A",
    });

    const second = queue.enqueuePatch("two-sum", {
      notes: "AB",
    });

    expect(queue.read()).toEqual([first, second]);

    expect(otherTab.read()).toEqual([]);

    expect(fallback.hasVolatileData()).toBe(true);

    storageSpy.mockRestore();

    expect(fallback.flushVolatile()).toBe(true);

    expect(otherTab.read()).toEqual([first, second]);

    expect(fallback.hasVolatileData()).toBe(false);
  });

  it("flushes a volatile predecessor before persisting a new operation", () => {
    const fallback = createProgressStorage(USER_A, localStorage);

    const queue = createOfflineQueue(USER_A, fallback.storage);

    const otherTab = createOfflineQueue(USER_A, localStorage);

    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("Temporary storage failure");
    });

    const first = queue.enqueuePatch("two-sum", {
      notes: "A",
    });

    expect(otherTab.read()).toEqual([]);

    const second = queue.enqueuePatch("two-sum", {
      notes: "AB",
    });

    expect(otherTab.read()).toEqual([first, second]);

    expect(fallback.hasVolatileData()).toBe(false);
  });

  it("enumerates backing storage only once per queue read", () => {
    const fallback = createProgressStorage(USER_A, localStorage);
    const queue = createOfflineQueue(USER_A, fallback.storage);

    for (let i = 0; i < 20; i++) {
      queue.enqueuePatch(`problem-${i}`, {
        completed: true,
      });
    }

    const otherQueue = createOfflineQueue(USER_B, localStorage);

    otherQueue.enqueuePatch("private-problem", {
      notes: "Other account",
    });

    localStorage.setItem(GUEST_KEY, "guest-progress");

    const totalKeys = localStorage.length;

    const keySpy = vi.spyOn(Storage.prototype, "key");

    expect(queue.read()).toHaveLength(20);

    expect(keySpy).toHaveBeenCalledTimes(totalKeys);
  });

  it("includes durable and volatile operations in the same snapshot", () => {
    const fallback = createProgressStorage(USER_A, localStorage);
    const queue = createOfflineQueue(USER_A, fallback.storage);

    const first = queue.enqueuePatch("two-sum", {
      completed: true,
    });

    const storageSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });

    const second = queue.enqueuePatch("two-sum", {
      notes: "Pending note",
    });

    expect(fallback.hasVolatileData()).toBe(true);

    expect(queue.read()).toEqual([first, second]);

    storageSpy.mockRestore();

    expect(fallback.flushVolatile()).toBe(true);

    expect(queue.read()).toEqual([first, second]);

    expect(fallback.hasVolatileData()).toBe(false);
  });

  it("observes operations added or acknowledged by another tab", () => {
    const fallback = createProgressStorage(USER_A, localStorage);
    const queue = createOfflineQueue(USER_A, fallback.storage);
    const otherTab = createOfflineQueue(USER_A, localStorage);

    const first = queue.enqueuePatch("two-sum", {
      completed: true,
    });

    expect(queue.read()).toEqual([first]);

    const second = otherTab.enqueuePatch("binary-search", {
      bookmarked: true,
    });

    expect(queue.read()).toEqual([first, second]);

    otherTab.acknowledge(first.id);

    expect(queue.read()).toEqual([second]);

    otherTab.acknowledge(second.id);

    expect(queue.read()).toEqual([]);
  });
});
