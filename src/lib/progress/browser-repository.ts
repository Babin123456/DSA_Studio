import {
  createCloudRepository,
  type CloudRepository,
  type CloudSnapshot,
  type ProgressTransport,
} from "./cloud-repository";

import { createOfflineQueue, getQueuePrefix } from "./offline-queue";

import { createProgressCache, getCacheKey } from "./progress-cache";

import { createProgressStorage, getBrowserStorage } from "./progress-storage";

import type { ProgressPatch } from "./progress.types";

const REFRESH_INTERVAL_MS = 60_000;
const MIN_REFRESH_GAP_MS = 30_000;
const SYNC_DELAY_MS = 200;

export interface BrowserProgressSnapshot extends CloudSnapshot {
  ready: boolean;
  hasSynced: boolean;
  offline: boolean;
  storageWarning: string | null;
}

interface BrowserRepositoryOptions {
  userId: string;
  transport: ProgressTransport;
}

export function createBrowserProgressRepository(options: BrowserRepositoryOptions) {
  const { userId, transport } = options;

  const backing = getBrowserStorage();

  const fallback = createProgressStorage(userId, backing);

  const queue = createOfflineQueue(userId, fallback.storage);

  const cache = backing ? createProgressCache(userId, backing) : null;

  const listeners = new Set<() => void>();

  let disposed = false;
  let started = false;
  let ready = false;
  let lastSyncAttemptAt: number | undefined;
  let lastSuccessfulSyncAt: number | undefined;

  let cacheWarning: string | null = null;

  let syncTimer: ReturnType<typeof setTimeout> | undefined;

  let refreshTimer: ReturnType<typeof setInterval> | undefined;

  let unloadHooked = false;

  function readCache() {
    try {
      return cache?.read() ?? null;
    } catch {
      cacheWarning = "Saved progress could not be read.";

      return null;
    }
  }

  const initial = readCache();

  ready = initial !== null;

  function isOffline(): boolean {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  /**
   * Coordinate synchronization across tabs.
   * The database RPC provides retry deduplication.
   */
  async function runExclusive(task: () => Promise<boolean>): Promise<boolean> {
    const run = async (): Promise<boolean> => {
      if (disposed || isOffline()) {
        return false;
      }

      fallback.flushVolatile();

      lastSyncAttemptAt = Date.now();
      const success = await task();

      if (disposed) {
        return false;
      }

      if (success) {
        ready = true;
        lastSuccessfulSyncAt = Date.now();

        if (cache) {
          try {
            cache.write(repository.getConfirmedProgress());

            cacheWarning = null;
          } catch {
            cacheWarning = "Cloud progress is saved, but the offline cache could not be updated.";
          }
        }
      }

      publish();

      return success;
    };

    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;

    if (!locks) {
      return run();
    }

    return locks.request(`dsa-studio:progress-sync:v1:${userId}`, run);
  }

  const repository: CloudRepository = createCloudRepository({
    userId,
    queue,
    transport,
    initialProgress: initial?.progress,
    runExclusive,
    onOperationConfirmed: (confirmedProgress) => {
      if (!cache) return;
      try {
        cache.write(confirmedProgress);
        cacheWarning = null;
      } catch {
        cacheWarning = "Cloud progress is saved, but the offline cache could not be updated.";
      }
    },
  });

  function getStorageWarning(): string | null {
    if (fallback.hasVolatileData()) {
      return "Some changes are only stored in memory. Keep this page open until synchronization succeeds.";
    }

    if (fallback.isMemoryOnly()) {
      return "Browser storage is unavailable. Offline changes cannot survive a page reload.";
    }

    return cacheWarning;
  }

  function makeSnapshot(): BrowserProgressSnapshot {
    return {
      ...repository.getSnapshot(),
      ready,
      hasSynced: lastSuccessfulSyncAt !== undefined,
      offline: isOffline(),
      storageWarning: getStorageWarning(),
    };
  }

  let snapshot = makeSnapshot();

  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!fallback.hasVolatileData()) {
      return;
    }

    event.preventDefault();

    event.returnValue = "";
  }

  function updateUnloadWarning(): void {
    if (!started || disposed) {
      return;
    }

    const required = fallback.hasVolatileData();

    if (required && !unloadHooked) {
      window.addEventListener("beforeunload", onBeforeUnload);

      unloadHooked = true;
    }

    if (!required && unloadHooked) {
      window.removeEventListener("beforeunload", onBeforeUnload);

      unloadHooked = false;
    }
  }

  function publish(): void {
    if (disposed) return;

    snapshot = makeSnapshot();

    updateUnloadWarning();

    listeners.forEach((listener) => listener());
  }

  const unsubscribeRepository = repository.subscribe(publish);

  function sync(): Promise<boolean> {
    if (disposed || isOffline()) {
      publish();

      return Promise.resolve(false);
    }

    return repository.sync();
  }

  function schedule(delay = SYNC_DELAY_MS): void {
    if (disposed || !started || isOffline()) {
      return;
    }

    clearTimeout(syncTimer);

    syncTimer = setTimeout(() => {
      syncTimer = undefined;

      void sync();
    }, delay);
  }

  function patch(problemId: string, changes: ProgressPatch): boolean {
    // Do not edit unknown cloud state when
    // neither a cache nor a server read exists.
    if (disposed || !ready) {
      return false;
    }

    const accepted = repository.patch(problemId, changes);

    publish();

    if (accepted) {
      schedule();
    }

    return accepted;
  }

  /**
   * Save a draft through the repository that owns it.
   * If that repository has already been disposed, retain
   * the draft in its original account's offline queue.
   */
  function saveNoteDraft(problemId: string, notes: string): boolean {
    if (!disposed) {
      return patch(problemId, { notes });
    }

    try {
      queue.enqueuePatch(problemId, { notes });

      fallback.flushVolatile();

      if (fallback.hasVolatileData()) {
        console.warn("Unable to durably preserve a pending note during account teardown.");

        return false;
      }

      return true;
    } catch {
      console.warn("Unable to preserve a pending note during account teardown.");

      return false;
    }
  }

  function reset(): boolean {
    if (disposed || !ready) {
      return false;
    }

    const accepted = repository.reset();

    publish();

    if (accepted) {
      schedule();
    }

    return accepted;
  }

  function onOnline(): void {
    publish();

    schedule(0);
  }

  function onOffline(): void {
    clearTimeout(syncTimer);

    syncTimer = undefined;

    publish();
  }

  function scheduleRefresh(): void {
    if (document.visibilityState !== "visible") return;

    const { pending, status } = repository.getSnapshot();
    if (status === "syncing") return;

    const lastRefresh = status === "error" ? lastSyncAttemptAt : lastSuccessfulSyncAt;
    const age = lastRefresh === undefined ? Infinity : Date.now() - lastRefresh;
    if ((pending > 0 && status !== "error") || age < 0 || age >= MIN_REFRESH_GAP_MS) {
      schedule(0);
    }
  }

  function onStorage(event: StorageEvent): void {
    if (disposed) return;

    if (event.storageArea && event.storageArea !== backing) {
      return;
    }

    // Another tab cleared localStorage.
    if (event.key === null) {
      repository.refreshLocal();

      schedule(0);

      return;
    }

    if (event.key.startsWith(getQueuePrefix(userId))) {
      repository.refreshLocal();

      if (repository.getSnapshot().pending > 0) schedule();

      return;
    }

    if (event.key === getCacheKey(userId)) {
      const cached = readCache();

      if (cached) {
        const restored = repository.restoreConfirmedProgress(cached.progress);

        if (restored) {
          ready = true;
        }
      } else {
        schedule(0);
      }

      publish();
    }
  }

  /**
   * Start synchronization after React mounts.
   * No browser listeners are registered during SSR.
   */
  function start(): void {
    if (started || disposed || typeof window === "undefined") {
      return;
    }

    started = true;

    window.addEventListener("online", onOnline);

    window.addEventListener("offline", onOffline);

    window.addEventListener("focus", scheduleRefresh);

    window.addEventListener("storage", onStorage);

    document.addEventListener("visibilitychange", scheduleRefresh);

    refreshTimer = setInterval(() => {
      if (document.hasFocus()) scheduleRefresh();
    }, REFRESH_INTERVAL_MS);

    publish();

    scheduleRefresh();
  }

  function subscribe(listener: () => void): () => void {
    if (disposed) {
      return () => {};
    }

    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }

  function getSnapshot(): BrowserProgressSnapshot {
    return snapshot;
  }

  function hasVolatileData(): boolean {
    return fallback.hasVolatileData();
  }

  function dispose(): void {
    if (disposed) return;

    disposed = true;

    clearTimeout(syncTimer);

    clearInterval(refreshTimer);

    if (typeof window !== "undefined" && started) {
      window.removeEventListener("online", onOnline);

      window.removeEventListener("offline", onOffline);

      window.removeEventListener("focus", scheduleRefresh);

      window.removeEventListener("storage", onStorage);

      window.removeEventListener("beforeunload", onBeforeUnload);

      document.removeEventListener("visibilitychange", scheduleRefresh);
    }

    unsubscribeRepository();

    repository.dispose();

    snapshot = {
      ...repository.getSnapshot(),
      ready: false,
      hasSynced: false,
      offline: isOffline(),
      storageWarning: null,
    };

    listeners.forEach((listener) => listener());

    listeners.clear();
  }

  return {
    start,
    sync,
    patch,
    saveNoteDraft,
    reset,
    subscribe,
    getSnapshot,
    hasVolatileData,
    dispose,
  };
}

export type BrowserProgressRepository = ReturnType<typeof createBrowserProgressRepository>;
