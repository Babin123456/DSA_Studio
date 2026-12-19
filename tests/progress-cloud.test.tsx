import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCloudRepository,
  type ProgressTransport,
} from "../src/lib/progress/cloud-repository";

import { createOfflineQueue, getQueuePrefix } from "../src/lib/progress/offline-queue";

import type { ProgressEntry } from "../src/lib/progress-store";

import type { ProgressRecord } from "../src/lib/progress/progress.types";

const USER_A = "00000000-0000-4000-8000-000000000064";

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

function deferred<T>() {
  let resolve!: (value: T) => void;

  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function setup(initial: Record<string, ProgressEntry> = {}) {
  const server = new Map(Object.entries(initial));

  const queue = createOfflineQueue(USER_A, localStorage);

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
      entry: { ...value },
    };
  });

  const reset = vi.fn<ProgressTransport["reset"]>(async () => {
    server.clear();
  });

  const transport = {
    load,
    save,
    reset,
  };

  const repository = createCloudRepository({
    userId: USER_A,
    queue,
    transport,
  });

  return {
    repository,
    queue,
    server,
    transport,
    load,
    save,
    reset,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("cloud progress repository", () => {
  it("loads confirmed progress from the server", async () => {
    const { repository, load } = setup({
      "two-sum": entry({
        completed: true,
      }),
    });

    expect(await repository.sync()).toBe(true);

    expect(load).toHaveBeenCalledWith(USER_A);

    expect(repository.getSnapshot().progress["two-sum"].completed).toBe(true);

    expect(repository.getSnapshot().status).toBe("idle");

    expect(repository.getSnapshot()).toBe(repository.getSnapshot());
  });

  it("updates the UI before contacting the server", () => {
    const { repository, save } = setup();

    const listener = vi.fn();

    const unsubscribe = repository.subscribe(listener);

    expect(
      repository.patch("two-sum", {
        completed: true,
      }),
    ).toBe(true);

    expect(repository.getSnapshot().progress["two-sum"].completed).toBe(true);

    expect(repository.getSnapshot().pending).toBe(1);

    expect(save).not.toHaveBeenCalled();

    expect(listener).toHaveBeenCalled();

    unsubscribe();
  });

  it("restores persisted offline edits", () => {
    const { queue, transport } = setup();

    queue.enqueuePatch("two-sum", {
      notes: "Offline note",
    });

    const restored = createCloudRepository({
      userId: USER_A,
      queue,
      transport,
      initialProgress: {
        "two-sum": entry({
          bookmarked: true,
        }),
      },
    });

    expect(restored.getSnapshot().progress["two-sum"]).toMatchObject({
      bookmarked: true,
      notes: "Offline note",
    });

    expect(restored.getSnapshot().pending).toBe(1);
  });

  it("acknowledges successful writes and preserves other fields", async () => {
    const { repository, queue, server } = setup({
      "two-sum": entry({
        notes: "Original note",
      }),
    });

    repository.patch("two-sum", {
      bookmarked: true,
    });

    expect(await repository.sync()).toBe(true);

    expect(queue.hasPending()).toBe(false);

    expect(server.get("two-sum")).toMatchObject({
      bookmarked: true,
      notes: "Original note",
    });

    expect(repository.getSnapshot().progress["two-sum"]).toMatchObject({
      bookmarked: true,
      notes: "Original note",
    });
  });

  it("retains failed writes and retries successfully", async () => {
    const { repository, queue, save } = setup();

    save.mockRejectedValueOnce(new Error("Network unavailable"));

    repository.patch("two-sum", {
      completed: true,
    });

    expect(await repository.sync()).toBe(false);

    expect(queue.hasPending()).toBe(true);

    expect(repository.getSnapshot().status).toBe("error");

    expect(repository.getSnapshot().progress["two-sum"].completed).toBe(true);

    expect(await repository.sync()).toBe(true);

    expect(queue.hasPending()).toBe(false);

    expect(repository.getSnapshot().status).toBe("idle");
  });

  it("processes resets in the correct order", async () => {
    const { repository, server, queue } = setup();

    repository.patch("two-sum", {
      completed: true,
    });

    repository.reset();

    repository.patch("linked-list", {
      completed: true,
    });

    expect(repository.getSnapshot().progress["two-sum"]).toBeUndefined();

    expect(await repository.sync()).toBe(true);

    expect(server.has("two-sum")).toBe(false);

    expect(server.get("linked-list")?.completed).toBe(true);

    expect(queue.hasPending()).toBe(false);
  });

  it("preserves newer edits while an earlier write is in flight", async () => {
    const { repository, save, server, queue } = setup();

    const started = deferred<void>();

    const response = deferred<ProgressRecord>();

    save.mockImplementationOnce(async (operation) => {
      started.resolve();

      const record = await response.promise;

      server.set(operation.problemId, record.entry);

      return record;
    });

    repository.patch("two-sum", {
      completed: true,
    });

    const syncing = repository.sync();

    await started.promise;

    repository.patch("two-sum", {
      completed: false,
    });

    response.resolve({
      problemId: "two-sum",
      entry: entry({
        completed: true,
      }),
    });

    expect(await syncing).toBe(true);

    expect(save).toHaveBeenCalledTimes(2);

    expect(repository.getSnapshot().progress["two-sum"].completed).toBe(false);

    expect(queue.hasPending()).toBe(false);
  });

  it("shares one synchronization task between concurrent callers", async () => {
    const { repository, load } = setup();

    const first = repository.sync();

    const second = repository.sync();

    expect(first).toBe(second);

    await Promise.all([first, second]);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("ignores a late read response after disposal", async () => {
    const { repository, load } = setup();

    const started = deferred<void>();

    const response = deferred<ProgressRecord[]>();

    load.mockImplementationOnce(async () => {
      started.resolve();

      return response.promise;
    });

    const syncing = repository.sync();

    await started.promise;

    repository.dispose();

    response.resolve([
      {
        problemId: "two-sum",
        entry: entry({
          notes: "Private account data",
        }),
      },
    ]);

    expect(await syncing).toBe(false);

    expect(Object.keys(repository.getSnapshot().progress)).toHaveLength(0);
  });

  it("retains pending operations if disposed during a write", async () => {
    const { repository, queue, save } = setup();

    const started = deferred<void>();

    const response = deferred<ProgressRecord>();

    save.mockImplementationOnce(async () => {
      started.resolve();

      return response.promise;
    });

    repository.patch("two-sum", {
      completed: true,
    });

    const syncing = repository.sync();

    await started.promise;

    repository.dispose();

    response.resolve({
      problemId: "two-sum",
      entry: entry({
        completed: true,
      }),
    });

    expect(await syncing).toBe(false);

    expect(queue.hasPending()).toBe(true);

    expect(Object.keys(repository.getSnapshot().progress)).toHaveLength(0);
  });

  it("persists a completed reset before account teardown discards its snapshot", async () => {
    const { queue, transport, load } = setup();
    const onOperationConfirmed = vi.fn();
    const repository = createCloudRepository({
      userId: USER_A,
      queue,
      transport,
      onOperationConfirmed,
    });
    const started = deferred<void>();
    const response = deferred<ProgressRecord[]>();
    load.mockImplementationOnce(() => {
      started.resolve();
      return response.promise;
    });

    repository.reset();
    const syncing = repository.sync();
    await started.promise;
    response.resolve([]);
    queueMicrotask(() => repository.dispose());
    await syncing;

    expect(queue.hasPending()).toBe(false);
    expect(onOperationConfirmed).toHaveBeenCalledWith({});
  });

  it("preserves confirmed progress when a remote read fails", async () => {
    const { repository, load } = setup({
      "two-sum": entry({
        completed: true,
      }),
    });

    await repository.sync();

    load.mockRejectedValueOnce(new Error("Network unavailable"));

    expect(await repository.sync()).toBe(false);

    expect(repository.getSnapshot().progress["two-sum"].completed).toBe(true);

    expect(repository.getSnapshot().status).toBe("error");
  });

  it("does not upload corrupted queue entries", async () => {
    const { repository, queue, save, load } = setup();

    const operation = queue.enqueuePatch("two-sum", { completed: true });

    localStorage.setItem(`${getQueuePrefix(USER_A)}${operation.id}`, "{invalid-json");

    expect(await repository.sync()).toBe(false);

    expect(save).not.toHaveBeenCalled();

    expect(load).not.toHaveBeenCalled();

    expect(repository.getSnapshot().status).toBe("error");
  });

  it("runs synchronization through the supplied lock adapter", async () => {
    const { queue, transport } = setup();

    const runExclusive = vi.fn(async (task: () => Promise<boolean>) => task());

    const repository = createCloudRepository({
      userId: USER_A,
      queue,
      transport,
      runExclusive,
    });

    await repository.sync();

    expect(runExclusive).toHaveBeenCalledTimes(1);
  });

  it("acknowledges replayed patches whose rows were deleted", async () => {
    const { repository, queue, save } = setup();

    repository.patch("two-sum", {
      completed: true,
    });

    save.mockResolvedValueOnce(null);

    expect(await repository.sync()).toBe(true);

    expect(queue.hasPending()).toBe(false);

    expect(repository.getSnapshot().progress["two-sum"]).toBeUndefined();
  });

  it("preserves the original operation ID across retries", async () => {
    const { repository, queue, save } = setup();

    repository.patch("two-sum", {
      completed: true,
    });

    const [operation] = queue.read();

    save.mockRejectedValueOnce(new Error("Connection lost"));

    expect(await repository.sync()).toBe(false);

    expect(await repository.sync()).toBe(true);

    expect(save).toHaveBeenCalledTimes(2);

    expect(save.mock.calls[0][0].id).toBe(operation.id);

    expect(save.mock.calls[1][0].id).toBe(operation.id);

    expect(queue.hasPending()).toBe(false);
  });
});
