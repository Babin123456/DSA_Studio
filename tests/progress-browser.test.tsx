import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBrowserProgressRepository,
  type BrowserProgressRepository,
} from "../src/lib/progress/browser-repository";

import { createProgressCache, getCacheKey } from "../src/lib/progress/progress-cache";

import { createOfflineQueue } from "../src/lib/progress/offline-queue";

import type { ProgressTransport } from "../src/lib/progress/cloud-repository";

import type { ProgressEntry } from "../src/lib/progress-store";

const USER_A = "00000000-0000-4000-8000-000000000064";

const USER_B = "00000000-0000-4000-8000-000000000065";

const GUEST_KEY = "dsa-sheet-progress-v1";

const repositories: BrowserProgressRepository[] = [];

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

function setup(userId = USER_A, initial: Record<string, ProgressEntry> = {}) {
  const server = new Map(Object.entries(initial));

  const load = vi.fn<ProgressTransport["load"]>(async () =>
    Array.from(server, ([problemId, value]) => ({
      problemId,
      entry: { ...value },
    })),
  );

  const save = vi.fn<ProgressTransport["save"]>(async (operation) => {
    const value = {
      ...entry(),
      ...server.get(operation.problemId),
      ...operation.patch,
    };

    server.set(operation.problemId, value);

    return {
      problemId: operation.problemId,
      entry: value,
    };
  });

  const reset = vi.fn<ProgressTransport["reset"]>(async () => {
    server.clear();
  });

  const repository = createBrowserProgressRepository({
    userId,
    transport: {
      load,
      save,
      reset,
    },
  });

  repositories.push(repository);

  return {
    repository,
    server,
    load,
    save,
    reset,
  };
}

beforeEach(() => {
  localStorage.clear();

  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

afterEach(() => {
  for (const repository of repositories) {
    repository.dispose();
  }

  repositories.length = 0;

  vi.useRealTimers();

  vi.restoreAllMocks();
});

describe("browser progress repository", () => {
  it("loads and persists confirmed cloud progress", async () => {
    const { repository } = setup(USER_A, {
      "two-sum": entry({
        completed: true,
      }),
    });

    expect(repository.getSnapshot().ready).toBe(false);

    expect(await repository.sync()).toBe(true);

    expect(repository.getSnapshot().ready).toBe(true);

    const cache = createProgressCache(USER_A, localStorage);

    expect(cache.read()?.progress["two-sum"].completed).toBe(true);
  });

  it("restores cached progress while offline", async () => {
    createProgressCache(USER_A, localStorage).write({
      "two-sum": entry({
        notes: "Previously saved note",
      }),
    });

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

    const { repository, load } = setup();

    expect(repository.getSnapshot().ready).toBe(true);

    expect(repository.getSnapshot().offline).toBe(true);

    expect(repository.getSnapshot().progress["two-sum"].notes).toBe("Previously saved note");

    expect(await repository.sync()).toBe(false);

    expect(load).not.toHaveBeenCalled();
  });

  it("rejects edits when initial cloud state is unknown", () => {
    const { repository } = setup();

    expect(repository.patch("two-sum", { completed: true })).toBe(false);

    expect(repository.reset()).toBe(false);

    expect(repository.getSnapshot().pending).toBe(0);
  });

  it("restores cached progress and pending offline edits", () => {
    createProgressCache(USER_A, localStorage).write({
      "two-sum": entry({
        bookmarked: true,
      }),
    });

    createOfflineQueue(USER_A, localStorage).enqueuePatch("two-sum", {
      notes: "Pending offline note",
    });

    const { repository } = setup();

    expect(repository.getSnapshot().progress["two-sum"]).toMatchObject({
      bookmarked: true,
      notes: "Pending offline note",
    });

    expect(repository.getSnapshot().pending).toBe(1);
  });

  it("keeps authenticated accounts and guest progress separate", async () => {
    localStorage.setItem(GUEST_KEY, "guest-progress");

    const a = setup(USER_A);

    await a.repository.sync();

    a.repository.patch("two-sum", { notes: "Private A note" });

    await a.repository.sync();

    const b = setup(USER_B);

    expect(b.repository.getSnapshot().progress["two-sum"]).toBeUndefined();

    await b.repository.sync();

    expect(localStorage.getItem(GUEST_KEY)).toBe("guest-progress");
  });

  it("automatically synchronizes accepted edits", async () => {
    vi.useFakeTimers();

    const { repository, save } = setup();

    await repository.sync();

    repository.start();

    repository.patch("two-sum", { completed: true });

    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(250);

    expect(save).toHaveBeenCalledTimes(1);

    expect(repository.getSnapshot().pending).toBe(0);
  });

  it("retries pending changes after reconnecting", async () => {
    vi.useFakeTimers();

    const { repository, save } = setup();

    await repository.sync();

    repository.start();

    const online = vi.spyOn(navigator, "onLine", "get");

    online.mockReturnValue(false);

    window.dispatchEvent(new Event("offline"));

    repository.patch("two-sum", { completed: true });

    await vi.advanceTimersByTimeAsync(500);

    expect(save).not.toHaveBeenCalled();

    expect(repository.getSnapshot().pending).toBe(1);

    online.mockReturnValue(true);

    window.dispatchEvent(new Event("online"));

    await vi.advanceTimersByTimeAsync(250);

    expect(save).toHaveBeenCalledTimes(1);

    expect(repository.getSnapshot().pending).toBe(0);
  });

  it("refreshes remote progress when the window gains focus", async () => {
    vi.useFakeTimers();

    const { repository, server } = setup();

    await repository.sync();

    repository.start();

    server.set("binary-search", entry({ completed: true }));

    window.dispatchEvent(new Event("focus"));

    await vi.advanceTimersByTimeAsync(250);

    expect(repository.getSnapshot().progress["binary-search"].completed).toBe(true);
  });

  it("warns when pending changes exist only in memory", async () => {
    const { repository } = setup();

    await repository.sync();

    const storageSpy = vi.spyOn(Storage.prototype, "setItem");

    storageSpy.mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });

    expect(repository.patch("two-sum", { completed: true })).toBe(true);

    expect(repository.hasVolatileData()).toBe(true);

    expect(repository.getSnapshot().storageWarning).toContain("memory");

    storageSpy.mockRestore();

    expect(await repository.sync()).toBe(true);

    expect(repository.hasVolatileData()).toBe(false);
  });

  it("accepts cache updates from another tab", () => {
    vi.useFakeTimers();

    const { repository } = setup();

    repository.start();

    createProgressCache(USER_A, localStorage).write({
      "two-sum": entry({
        completed: true,
      }),
    });

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: getCacheKey(USER_A),
        storageArea: localStorage,
      }),
    );

    expect(repository.getSnapshot().ready).toBe(true);

    expect(repository.getSnapshot().progress["two-sum"].completed).toBe(true);
  });

  it("ignores cache events for another account", () => {
    vi.useFakeTimers();

    const { repository } = setup(USER_A);

    repository.start();

    createProgressCache(USER_B, localStorage).write({
      "two-sum": entry({
        notes: "User B private note",
      }),
    });

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: getCacheKey(USER_B),
        storageArea: localStorage,
      }),
    );

    expect(repository.getSnapshot().progress["two-sum"]).toBeUndefined();
  });

  it("stops synchronization and clears visible data on disposal", async () => {
    vi.useFakeTimers();

    const { repository, load } = setup(USER_A, {
      "two-sum": entry({
        notes: "Private note",
      }),
    });

    await repository.sync();

    repository.start();

    repository.dispose();

    const previousCalls = load.mock.calls.length;

    window.dispatchEvent(new Event("online"));

    window.dispatchEvent(new Event("focus"));

    await vi.advanceTimersByTimeAsync(60_000);

    expect(load).toHaveBeenCalledTimes(previousCalls);

    expect(Object.keys(repository.getSnapshot().progress)).toHaveLength(0);

    expect(repository.patch("two-sum", { completed: true })).toBe(false);
  });
  it("preserves newer server progress when a reset is replayed", async () => {
    const { repository, server, reset } = setup();

    await repository.sync();

    repository.reset();

    // Simulate an already-applied reset followed
    // by a newer update from another device.
    reset.mockImplementationOnce(async () => {
      server.set(
        "binary-search",
        entry({
          completed: true,
          notes: "Newer remote progress",
        }),
      );
    });

    expect(await repository.sync()).toBe(true);

    expect(repository.getSnapshot().progress["binary-search"]).toMatchObject({
      completed: true,
      notes: "Newer remote progress",
    });

    expect(repository.getSnapshot().pending).toBe(0);
  });

  it("retains pending operations after a failed server write", async () => {
    const { repository, save } = setup();

    await repository.sync();

    repository.patch("two-sum", {
      completed: true,
      notes: "Unsynchronized progress",
    });

    save.mockRejectedValueOnce(new Error("Temporary network failure"));

    expect(await repository.sync()).toBe(false);

    expect(repository.getSnapshot().pending).toBe(1);

    expect(repository.getSnapshot().progress["two-sum"]).toMatchObject({
      completed: true,
      notes: "Unsynchronized progress",
    });

    const queue = createOfflineQueue(USER_A, localStorage);

    const [operation] = queue.read();

    expect(operation).toBeDefined();

    expect(await repository.sync()).toBe(true);

    expect(repository.getSnapshot().pending).toBe(0);

    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: operation.id,
      }),
    );
  });
});
