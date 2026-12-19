import type { ProgressEntry, ProgressMap } from "../progress-store";
import type { OfflineQueue, ProgressOperation } from "./offline-queue";
import type { ProgressPatch, ProgressRecord } from "./progress.types";

export type PatchOperation = Extract<ProgressOperation, { kind: "patch" }>;
export type ResetOperation = Extract<ProgressOperation, { kind: "reset" }>;

export interface ProgressTransport {
  load(userId: string): Promise<ProgressRecord[]>;
  save(operation: PatchOperation): Promise<ProgressRecord | null>;
  reset(operation: ResetOperation): Promise<void>;
}

export interface CloudSnapshot {
  progress: ProgressMap;
  pending: number;
  status: "idle" | "syncing" | "error";
  error: string | null;
}

interface CloudRepositoryOptions {
  userId: string;
  queue: OfflineQueue;
  transport: ProgressTransport;
  initialProgress?: ProgressMap;
  runExclusive?: (task: () => Promise<boolean>) => Promise<boolean>;
  onOperationConfirmed?: (confirmed: ProgressMap) => void;
}

const EMPTY_ENTRY: Readonly<ProgressEntry> = {
  completed: false,
  bookmarked: false,
  needsRevision: false,
  notes: "",
  whiteboard: "",
  completedAt: null,
  lastRevisedAt: null,
};

function emptyMap(): ProgressMap {
  return Object.create(null) as ProgressMap;
}

function copyMap(source: ProgressMap): ProgressMap {
  return Object.assign(emptyMap(), source);
}

function recordsToMap(records: ProgressRecord[]): ProgressMap {
  const result = emptyMap();
  for (const record of records) {
    result[record.problemId] = { ...record.entry };
  }
  return result;
}

/** Apply pending operations without changing confirmed server state. */
export function applyOperations(
  confirmed: ProgressMap,
  operations: ProgressOperation[],
): ProgressMap {
  let result = copyMap(confirmed);
  for (const operation of operations) {
    if (operation.kind === "reset") {
      result = emptyMap();
      continue;
    }
    const id = operation.problemId;
    result[id] = { ...EMPTY_ENTRY, ...result[id], ...operation.patch };
  }
  return result;
}

/** One cloud repository belongs to exactly one authenticated account. */
export function createCloudRepository(options: CloudRepositoryOptions) {
  const { userId, queue, transport, runExclusive = (task) => task() } = options;
  const listeners = new Set<() => void>();
  let confirmed = copyMap(options.initialProgress ?? emptyMap());
  let disposed = false;
  let inFlight: Promise<boolean> | null = null;

  let snapshot: CloudSnapshot = {
    progress: confirmed,
    pending: 0,
    status: "idle",
    error: null,
  };

  function readOperations(): ProgressOperation[] {
    const operations = queue.read();
    for (const operation of operations) {
      if (operation.expectedUserId !== userId) {
        throw new Error("Progress queue account mismatch.");
      }
    }
    return operations;
  }

  function notify(): void {
    if (disposed) return;
    listeners.forEach((listener) => listener());
  }

  function publish(status: CloudSnapshot["status"], error: string | null = null): void {
    if (disposed) return;
    const operations = readOperations();
    snapshot = {
      progress: applyOperations(confirmed, operations),
      pending: operations.length,
      status,
      error,
    };
    notify();
  }

  function reportError(message: string): void {
    if (disposed) return;
    try {
      publish("error", message);
    } catch {
      // Keep the last readable snapshot if storage becomes unavailable.
      snapshot = { ...snapshot, status: "error", error: message };
      notify();
    }
  }

  function refreshLocal(): void {
    if (disposed) return;
    try {
      publish(snapshot.status, snapshot.error);
    } catch {
      reportError("Unable to read pending progress.");
    }
  }

  function patch(problemId: string, changes: ProgressPatch): boolean {
    if (disposed) return false;
    try {
      queue.enqueuePatch(problemId, changes);
    } catch {
      reportError("Unable to queue your progress change.");
      return false;
    }
    refreshLocal();
    return true;
  }

  function reset(): boolean {
    if (disposed) return false;
    try {
      queue.enqueueReset();
    } catch {
      reportError("Unable to queue your progress reset.");
      return false;
    }
    refreshLocal();
    return true;
  }

  /** Process operations sequentially. Never acknowledge a failed request. */
  async function performSync(): Promise<boolean> {
    if (disposed) return false;
    publish("syncing");
    let needsRefresh = true;

    while (!disposed) {
      const [operation] = readOperations();
      if (!operation) {
        if (needsRefresh) {
          const records = await transport.load(userId);
          if (disposed) return false;
          confirmed = recordsToMap(records);
          needsRefresh = false;
          // New edits may have arrived while loading.
          if (readOperations().length > 0) {
            publish("syncing");
            continue;
          }
        }
        publish("idle");
        if (readOperations().length > 0) {
          continue;
        }
        return true;
      }

      if (operation.kind === "patch") {
        const record = await transport.save(operation);
        if (disposed) return false;
        needsRefresh = true;
        confirmed = copyMap(confirmed);
        if (record === null) {
          // A previously applied patch may have been removed by a later reset.
          delete confirmed[operation.problemId];
        } else {
          if (record.problemId !== operation.problemId) {
            throw new Error("Unexpected progress response.");
          }
          confirmed[record.problemId] = { ...record.entry };
        }
      } else {
        await transport.reset(operation);
        if (disposed) return false;
        // A replayed reset may already have succeeded on an earlier request.
        // Read current server state instead of assuming it is empty.
        const records = await transport.load(userId);
        if (disposed) return false;
        confirmed = recordsToMap(records);
        needsRefresh = false;
      }

      // Acknowledge only the successfully processed operation.
      queue.acknowledge(operation.id);
      if (!disposed) {
        options.onOperationConfirmed?.(copyMap(confirmed));
      }
      publish("syncing");
    }
    return false;
  }

  /** Concurrent callers share a single synchronization task. */
  function sync(): Promise<boolean> {
    if (disposed) return Promise.resolve(false);
    if (inFlight) return inFlight;

    inFlight = Promise.resolve()
      .then(() => runExclusive(performSync))
      .catch((error: unknown) => {
        console.error("[Progress Sync] Synchronization failed:", error);

        reportError("Unable to synchronize progress. Pending changes will be retained.");

        return false;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  /** Restore a confirmed cache update from another tab when idle. */
  function restoreConfirmedProgress(progress: ProgressMap): boolean {
    if (disposed || inFlight) return false;
    confirmed = copyMap(progress);
    refreshLocal();
    return true;
  }

  function getSnapshot(): CloudSnapshot {
    return snapshot;
  }

  function getConfirmedProgress(): ProgressMap {
    return confirmed;
  }

  function subscribe(listener: () => void): () => void {
    if (disposed) return () => {};
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /** Discard private in-memory state while preserving durable operations. */
  function dispose(): void {
    disposed = true;
    listeners.clear();
    confirmed = emptyMap();
    snapshot = {
      progress: confirmed,
      pending: 0,
      status: "idle",
      error: null,
    };
  }

  refreshLocal();

  return {
    patch,
    reset,
    sync,
    refreshLocal,
    restoreConfirmedProgress,
    getSnapshot,
    getConfirmedProgress,
    subscribe,
    dispose,
  };
}

export type CloudRepository = ReturnType<typeof createCloudRepository>;
