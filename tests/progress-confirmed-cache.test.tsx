import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBrowserProgressRepository,
  type BrowserProgressRepository,
} from "../src/lib/progress/browser-repository";

import { createProgressCache } from "../src/lib/progress/progress-cache";

import type { ProgressTransport } from "../src/lib/progress/cloud-repository";

import type { ProgressEntry } from "../src/lib/progress-store";

const USER_A = "00000000-0000-4000-8000-000000000064";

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

function setup(
  initial: Record<string, ProgressEntry> = {},
  overrides: Partial<ProgressTransport> = {},
) {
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
    return { problemId: operation.problemId, entry: value };
  });

  const reset = vi.fn<ProgressTransport["reset"]>(async () => {
    server.clear();
  });

  const transport: ProgressTransport = {
    load: overrides.load ?? load,
    save: overrides.save ?? save,
    reset: overrides.reset ?? reset,
  };

  const repository = createBrowserProgressRepository({ userId: USER_A, transport });
  repositories.push(repository);

  return { repository, server, load, save, reset };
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
  vi.restoreAllMocks();
});

describe("per-operation confirmed cache writes", () => {
  it("cache is written after transport.save succeeds even when transport.load fails", async () => {
    // Prime repository with an initial sync so it's ready.
    const failLoad = vi
      .fn<ProgressTransport["load"]>()
      .mockRejectedValue(new Error("Network error"));

    // First create a repo with working load, do initial sync, then dispose.
    const primer = setup({ "two-sum": entry({ completed: false }) });
    await primer.repository.sync();
    primer.repository.dispose();

    // Now create fresh repo. Cache already has two-sum: completed: false.
    // Override load to fail after save succeeds.
    const saveImpl = vi.fn<ProgressTransport["save"]>(async (operation) => {
      return {
        problemId: operation.problemId,
        entry: { ...entry(), ...operation.patch },
      };
    });

    const { repository } = setup({}, { load: failLoad, save: saveImpl });

    // Repository is ready because cache exists.
    expect(repository.getSnapshot().ready).toBe(true);

    // Queue a patch.
    repository.patch("two-sum", { completed: true });

    // Sync: save succeeds, load fails.
    const result = await repository.sync();

    expect(result).toBe(false);
    expect(saveImpl).toHaveBeenCalledOnce();

    // Cache should now contain the confirmed value from the successful save.
    const cache = createProgressCache(USER_A, localStorage);
    const cached = cache.read();
    expect(cached).not.toBeNull();
    expect(cached!.progress["two-sum"]).toBeDefined();
    expect(cached!.progress["two-sum"].completed).toBe(true);
  });

  it("cache is not written when transport.save itself fails", async () => {
    // Create initial cache so repo is ready.
    createProgressCache(USER_A, localStorage).write({
      "two-sum": entry({ completed: false }),
    });

    const failSave = vi.fn<ProgressTransport["save"]>().mockRejectedValue(new Error("Save failed"));
    const failLoad = vi.fn<ProgressTransport["load"]>().mockRejectedValue(new Error("Load failed"));

    // Track cache writes.
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    const initialWriteCount = setItemSpy.mock.calls.length;

    const { repository } = setup({}, { save: failSave, load: failLoad });
    expect(repository.getSnapshot().ready).toBe(true);

    repository.patch("two-sum", { completed: true });

    const result = await repository.sync();
    expect(result).toBe(false);

    // No new cache writes should have occurred for the confirmed cache key.
    const cacheWrites = setItemSpy.mock.calls
      .slice(initialWriteCount)
      .filter(([key]) => key.includes("progress-cache"));
    expect(cacheWrites).toHaveLength(0);

    setItemSpy.mockRestore();
  });

  it("cache is written per operation when multiple patches precede a failed load", async () => {
    // Prime cache.
    createProgressCache(USER_A, localStorage).write({
      "two-sum": entry({ completed: false }),
      "binary-search": entry({ completed: false }),
    });

    const failLoad = vi
      .fn<ProgressTransport["load"]>()
      .mockRejectedValue(new Error("Network error"));

    const saveImpl = vi.fn<ProgressTransport["save"]>(async (operation) => ({
      problemId: operation.problemId,
      entry: { ...entry(), ...operation.patch },
    }));

    const { repository } = setup({}, { load: failLoad, save: saveImpl });

    expect(repository.getSnapshot().ready).toBe(true);

    repository.patch("two-sum", { completed: true });
    repository.patch("binary-search", { completed: true });

    await repository.sync();

    expect(saveImpl).toHaveBeenCalledTimes(2);

    const cache = createProgressCache(USER_A, localStorage);
    const cached = cache.read();
    expect(cached).not.toBeNull();
    expect(cached!.progress["two-sum"]?.completed).toBe(true);
    expect(cached!.progress["binary-search"]?.completed).toBe(true);
  });

  it("failed cache write surfaces storageWarning", async () => {
    createProgressCache(USER_A, localStorage).write({
      "two-sum": entry({ completed: false }),
    });

    const saveImpl = vi.fn<ProgressTransport["save"]>(async (operation) => ({
      problemId: operation.problemId,
      entry: { ...entry(), ...operation.patch },
    }));
    const failLoad = vi
      .fn<ProgressTransport["load"]>()
      .mockRejectedValue(new Error("Network error"));

    const { repository } = setup({}, { load: failLoad, save: saveImpl });
    expect(repository.getSnapshot().ready).toBe(true);

    repository.patch("two-sum", { completed: true });

    // Make setItem throw on cache writes.
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation((key) => {
      if (key.includes("progress-cache")) {
        throw new DOMException("Storage full", "QuotaExceededError");
      }
    });

    await repository.sync();

    expect(repository.getSnapshot().storageWarning).not.toBeNull();
    expect(repository.getSnapshot().storageWarning).toContain("offline cache");

    setItemSpy.mockRestore();
  });

  it("full-success path still writes the cache (regression)", async () => {
    const { repository, save, load } = setup({ "two-sum": entry({ completed: false }) });

    // Initial sync to make ready.
    await repository.sync();

    repository.patch("two-sum", { completed: true });

    // Both save and load succeed.
    const result = await repository.sync();
    expect(result).toBe(true);

    expect(save).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledTimes(2); // initial + post-sync

    const cache = createProgressCache(USER_A, localStorage);
    const cached = cache.read();
    expect(cached).not.toBeNull();
    expect(cached!.progress["two-sum"]?.completed).toBe(true);
    expect(repository.getSnapshot().storageWarning).toBeNull();
  });
});
