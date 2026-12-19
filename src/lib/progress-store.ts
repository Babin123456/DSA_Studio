import { z } from "zod";
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";

import type { BrowserProgressRepository } from "./progress/browser-repository";

export interface ProgressEntry {
  completed: boolean;
  needsRevision: boolean;
  bookmarked: boolean;
  notes: string;
  whiteboard: string;
  completedAt: string | null;
  lastRevisedAt: string | null;
}

export type ProgressMap = Record<string, ProgressEntry>;

const exportEntrySchema = z.object({
  completed: z.boolean(),
  needsRevision: z.boolean(),
  bookmarked: z.boolean(),
  notes: z.string(),
  whiteboard: z.string().max(250_000).default(""),
  completedAt: z.string().nullable(),
  lastRevisedAt: z.string().nullable(),
});

const exportProblemIdSchema = z
  .string()
  .refine((id) => id.trim() !== "" && !id.includes("\0") && !Object.hasOwn(Object.prototype, id));

export const progressExportSchema = z.object({
  version: z.literal(1),
  progress: z.record(exportProblemIdSchema, exportEntrySchema),
});

export const STORAGE_KEY = "dsa-sheet-progress-v1";

const EMPTY_MAP: ProgressMap = Object.freeze({});

function getServerSnapshot(): ProgressMap {
  return EMPTY_MAP;
}

const listeners = new Set<() => void>();

let cache: ProgressMap | null = null;

// ==========================================
// AUTHENTICATED CLOUD REPOSITORY
// ==========================================

let activeCloud: BrowserProgressRepository | null = null;
export interface ProgressAccess {
  owner: string;
  ready: boolean;
  repository: BrowserProgressRepository | null;
}

const GUEST_ACCESS: ProgressAccess = {
  owner: "guest",
  ready: true,
  repository: null,
};

export const ProgressAccessContext = createContext<ProgressAccess | undefined>(undefined);

export function useProgressAccess(): ProgressAccess {
  return useContext(ProgressAccessContext) ?? GUEST_ACCESS;
}
let unsubscribeCloud: (() => void) | undefined;

function cloudRepository(): BrowserProgressRepository | null {
  return typeof window === "undefined" ? null : activeCloud;
}

/**
 * Attach the repository belonging to the currently
 * authenticated account.
 */
export function attachCloudProgress(repository: BrowserProgressRepository): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  unsubscribeCloud?.();

  activeCloud = repository;

  unsubscribeCloud = repository.subscribe(notify);

  notify();

  return () => {
    if (activeCloud !== repository) {
      return;
    }

    unsubscribeCloud?.();

    unsubscribeCloud = undefined;

    activeCloud = null;

    // Reload guest progress when returning to guest mode.
    cache = null;

    notify();
  };
}

// ==========================================
// DIRTY DRAFT REGISTRY
// ==========================================

/** Map of owner → Set<problemId> for in-flight note drafts. */
const dirtyDraftRegistry = new Map<string, Set<string>>();

/**
 * Register that problemId has an unsaved draft.
 * Returns an unregister function.
 */
export function registerDirtyDraft(problemId: string, owner: string): () => void {
  let ids = dirtyDraftRegistry.get(owner);
  if (!ids) {
    ids = new Set();
    dirtyDraftRegistry.set(owner, ids);
  }
  ids.add(problemId);

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const set = dirtyDraftRegistry.get(owner);
    if (set) {
      set.delete(problemId);
      if (set.size === 0) {
        dirtyDraftRegistry.delete(owner);
      }
    }
  };
}

/** True when any registered draft is dirty. */
export function hasDirtyDrafts(): boolean {
  for (const ids of dirtyDraftRegistry.values()) {
    if (ids.size > 0) return true;
  }
  return false;
}

/**
 * Used before sign-out to prevent accidental loss
 * of progress that exists only in memory.
 */
export function hasVolatileProgress(): boolean {
  return (cloudRepository()?.hasVolatileData() ?? false) || hasDirtyDrafts();
}

/**
 * Choose the correct progress source.
 */
function visibleSnapshot(): ProgressMap {
  return cloudRepository()?.getSnapshot().progress ?? snapshot();
}

// ==========================================
// EXISTING GUEST LOCAL STORAGE
// ==========================================

function isBrowser(): boolean {
  try {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
  } catch {
    return false;
  }
}

function read(): ProgressMap {
  if (typeof window === "undefined") {
    return EMPTY_MAP;
  }

  if (cache) {
    return cache;
  }

  if (!isBrowser()) {
    return EMPTY_MAP;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return (cache = EMPTY_MAP);
    }

    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return (cache = EMPTY_MAP);
    }

    const normalized: ProgressMap = {};

    for (const [id, entry] of Object.entries(parsed)) {
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        normalized[id] = {
          ...defaultEntry(),
          ...(entry as ProgressEntry),
        };
      }
    }

    cache = normalized;
  } catch {
    cache = EMPTY_MAP;
  }

  return cache;
}

// ==========================================
// GUEST PENDING EDITS
// ==========================================

const pending = new Map<string, Partial<ProgressEntry>>();

let pendingReset = false;

let view: ProgressMap | null = null;

let viewBase: ProgressMap | null = null;

function hasPending(): boolean {
  return pendingReset || pending.size > 0;
}

function applyPending(stored: ProgressMap): ProgressMap {
  const next: ProgressMap = pendingReset ? {} : { ...stored };

  for (const [id, patch] of pending) {
    next[id] = {
      ...defaultEntry(),
      ...next[id],
      ...patch,
    };
  }

  return next;
}

/**
 * Stable guest snapshot containing saved progress
 * and pending local edits.
 */
function snapshot(): ProgressMap {
  const stored = read();

  if (!hasPending()) {
    return stored;
  }

  if (!view || viewBase !== stored) {
    view = applyPending(stored);

    viewBase = stored;
  }

  return view;
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

// ==========================================
// GUEST PERSISTENCE
// ==========================================

function commit(whiteboardChange?: { id: string; whiteboard: string }): boolean {
  if (!isBrowser()) return false;
  if (!whiteboardChange && !hasPending()) return true;

  cache = null;
  const updated = applyPending(read());
  const next = whiteboardChange
    ? {
        ...updated,
        [whiteboardChange.id]: {
          ...defaultEntry(),
          ...updated[whiteboardChange.id],
          whiteboard: whiteboardChange.whiteboard,
        },
      }
    : updated;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Preserve other pending guest edits. The whiteboard editor retains its own unsaved draft.
    notify();
    return false;
  }

  cache = next;
  pending.clear();
  pendingReset = false;
  view = null;
  notify();
  return true;
}

async function saveGuestWhiteboard(id: string, whiteboard: string): Promise<boolean> {
  const write = () => commit({ id, whiteboard });
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? locks.request(STORAGE_KEY, write).catch(() => false) : write();
}

const SETTLE_MS = 50;

let commitScheduled = false;

let unloadHooked = false;

function scheduleCommit(): void {
  if (!isBrowser()) {
    return;
  }

  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;

  if (!locks) {
    commit();

    return;
  }

  if (!unloadHooked) {
    unloadHooked = true;

    window.addEventListener("pagehide", () => commit());
  }

  if (commitScheduled) {
    return;
  }

  commitScheduled = true;

  const run = () => {
    commitScheduled = false;

    commit();
  };

  locks
    .request(STORAGE_KEY, async () => {
      run();

      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    })
    .catch(() => {
      if (commitScheduled) {
        run();
      }
    });
}

// ==========================================
// PUBLIC PROGRESS INTERFACE
// ==========================================

export function defaultEntry(): ProgressEntry {
  return {
    completed: false,
    needsRevision: false,
    bookmarked: false,
    notes: "",
    whiteboard: "",
    completedAt: null,
    lastRevisedAt: null,
  };
}

export function getEntry(id: string): ProgressEntry {
  const entry = visibleSnapshot()[id];

  return entry ? { ...defaultEntry(), ...entry } : defaultEntry();
}

export function hasNotes(notes: string | undefined): boolean {
  return typeof notes === "string" && notes.trim() !== "";
}

export function getAllProgress(): ProgressMap {
  return visibleSnapshot();
}

type EntryPatch = Partial<ProgressEntry> | ((entry: ProgressEntry) => Partial<ProgressEntry>);

/**
 * Route authenticated mutations to Supabase.
 * Preserve the original localStorage path for guests.
 */
function update(
  id: string,
  patch: EntryPatch,
  cloud: BrowserProgressRepository | null = cloudRepository(),
): void {
  if (cloud) {
    const current = cloud.getSnapshot().progress[id];

    const existing = current ? { ...defaultEntry(), ...current } : defaultEntry();

    const changes = typeof patch === "function" ? patch(existing) : patch;

    cloud.patch(id, changes);

    return;
  }

  // Original guest update behavior.

  cache = null;

  const current = snapshot();

  const existing = current[id] ? { ...defaultEntry(), ...current[id] } : defaultEntry();

  const changes = typeof patch === "function" ? patch(existing) : patch;

  pending.set(id, {
    ...pending.get(id),
    ...changes,
  });

  view = null;

  notify();

  scheduleCommit();
}

export const progressRepo = {
  toggleCompleted(id: string): void {
    update(id, (entry) => ({
      completed: !entry.completed,

      completedAt: !entry.completed ? new Date().toISOString() : null,
    }));
  },

  toggleBookmarked(id: string): void {
    update(id, (entry) => ({
      bookmarked: !entry.bookmarked,
    }));
  },

  toggleNeedsRevision(id: string): void {
    update(id, (entry) => ({
      needsRevision: !entry.needsRevision,

      lastRevisedAt: !entry.needsRevision ? null : new Date().toISOString(),
    }));
  },

  setNotes(id: string, notes: string): void {
    update(id, { notes });
  },

  async setWhiteboard(id: string, whiteboard: string): Promise<boolean> {
    if (whiteboard.length > 250_000) return false;
    const cloud = cloudRepository();
    return cloud ? cloud.patch(id, { whiteboard }) : saveGuestWhiteboard(id, whiteboard);
  },

  importProgress(imported: ProgressMap, mode: "merge" | "replace"): boolean {
    if (cloudRepository()) return false;

    if (mode === "replace") {
      pending.clear();
      pendingReset = true;
    }
    // Apply these entries to the latest guest snapshot after acquiring the lock.
    for (const [id, entry] of Object.entries(imported)) {
      pending.set(id, entry);
    }
    view = null;
    notify();
    scheduleCommit();
    return true;
  },

  resetAll(): void {
    const cloud = cloudRepository();

    if (cloud) {
      cloud.reset();

      return;
    }

    // Original guest reset behavior.

    pending.clear();

    pendingReset = true;

    view = null;

    notify();

    scheduleCommit();
  },
};

// ==========================================
// GUEST CROSS-TAB SYNCHRONIZATION
// ==========================================

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== STORAGE_KEY) {
    return;
  }

  cache = null;

  notify();

  if (hasPending()) {
    scheduleCommit();
  }
}

function subscribe(callback: () => void): () => void {
  if (listeners.size === 0 && isBrowser()) {
    cache = null;

    window.addEventListener("storage", onStorage);
  }

  listeners.add(callback);

  return () => {
    listeners.delete(callback);

    if (listeners.size === 0 && isBrowser()) {
      window.removeEventListener("storage", onStorage);
    }
  };
}

// ==========================================
// REACT HOOKS
// ==========================================

export function useProgressActions() {
  const { repository, ready } = useProgressAccess();

  return useMemo(() => {
    function apply(id: string, patch: EntryPatch): void {
      if (!ready) return;

      update(id, patch, repository);
    }

    return {
      toggleCompleted(id: string): void {
        apply(id, (entry) => ({
          completed: !entry.completed,
          completedAt: !entry.completed ? new Date().toISOString() : null,
        }));
      },

      toggleBookmarked(id: string): void {
        apply(id, (entry) => ({
          bookmarked: !entry.bookmarked,
        }));
      },

      toggleNeedsRevision(id: string): void {
        apply(id, (entry) => ({
          needsRevision: !entry.needsRevision,
          lastRevisedAt: !entry.needsRevision ? null : new Date().toISOString(),
        }));
      },

      markCompleted(id: string): void {
        apply(id, (entry) => ({
          completed: true,
          completedAt: entry.completedAt ?? new Date().toISOString(),
        }));
      },
      flagForRevision(id: string): void {
        apply(id, { needsRevision: true });
      },
      markReviewed(id: string): void {
        apply(id, { needsRevision: false, lastRevisedAt: new Date().toISOString() });
      },
      setNotes(id: string, notes: string): void {
        if (!ready) return;

        if (repository) {
          const saved = repository.saveNoteDraft(id, notes);
          if (!saved) {
            window.dispatchEvent(
              new CustomEvent("dsa:save-error", {
                detail: {
                  message:
                    "Note could not be saved. Your draft is preserved — sync will retry automatically.",
                },
              }),
            );
          }
          return;
        }

        update(id, { notes }, null);
      },
      async setWhiteboard(id: string, whiteboard: string): Promise<boolean> {
        if (!ready || whiteboard.length > 250_000) return false;
        if (repository) {
          return repository.patch(id, { whiteboard });
        }
        return saveGuestWhiteboard(id, whiteboard);
      },
    };
  }, [repository, ready]);
}

export function useProgress(): ProgressMap {
  const access = useContext(ProgressAccessContext);

  return useSyncExternalStore(
    access?.repository?.subscribe ?? subscribe,
    () => {
      if (!access) {
        return visibleSnapshot();
      }

      if (!access.ready) {
        return EMPTY_MAP;
      }

      if (access.repository) {
        return access.repository.getSnapshot().progress;
      }

      return snapshot();
    },
    getServerSnapshot,
  );
}

export function useProgressEntry(id: string): ProgressEntry {
  const all = useProgress();

  const entry = all[id];

  return entry ? { ...defaultEntry(), ...entry } : defaultEntry();
}
