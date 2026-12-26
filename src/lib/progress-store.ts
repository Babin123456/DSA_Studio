import {
  rateRevision,
  scheduleFields,
  setRevision,
  type Rating,
  type ReviewSchedule,
} from "./revision-schedule.ts";
import { z } from "zod";
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";

import type { BrowserProgressRepository } from "./progress/browser-repository";
import {
  GUEST_IDB_STALE_KEY,
  appendGuestRecoveryOp,
  applyGuestRecoveryOps,
  clearGuestRecoveryOp,
  clearGuestRecoveryOps,
  getGuestIndexedDb,
  guestEntriesEqual,
  foldCommittedIntoReplacement,
  guestRecoveryPending,
  isGuestRecoveryOpNewer,
  isGuestRecoveryStorageKey,
  compareGuestRecoveryOps,
  makeGuestRecoveryOp,
  openGuestProgressDb,
  parseLegacyGuestProgress,
  readGuestIndexedDb,
  readGuestRecoveryOps,
  retireSupersededRecoveryOpsLocked,
  stampGuestRecoveryOp,
  syncGuestStaleFlag,
  writeGuestIndexedDb,
  type GuestRecoveryOp,
} from "./progress/guest-progress-indexeddb.ts";

export interface ProgressEntry extends ReviewSchedule {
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
  ...scheduleFields,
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

// ==========================================
// GUEST INDEXEDDB SOURCE OF TRUTH (#38)
// ==========================================

/**
 * Once guest progress has been migrated, IndexedDB is the source of truth and
 * this holds the latest known IndexedDB snapshot. `null` means IndexedDB is
 * not (yet) authoritative, so guest reads use the legacy localStorage value.
 */
let idbSnapshot: ProgressMap | null = null;

let idbLoad: Promise<void> | null = null;

let idbWriteChain: Promise<void> = Promise.resolve();

let idbChannel: BroadcastChannel | null = null;

/** In-memory recovery ops used when the durable journal cannot be written. */
const memoryRecoveryOps: GuestRecoveryOp[] = [];

let lastJournaledOp: GuestRecoveryOp | null = null;

const GUEST_CHANNEL = "dsa-studio-guest-progress";

function legacyRaw(): string | null {
  try {
    return isBrowser() ? localStorage.getItem(STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function staleFlagSet(): boolean {
  try {
    return isBrowser() && localStorage.getItem(GUEST_IDB_STALE_KEY) === "1";
  } catch {
    return false;
  }
}

let guestEpoch = 0;
/** Logical generation for newly queued ops. Advances as soon as a reset is queued. */
let logicalEpoch = 0;

function syncLogicalEpoch(epoch: number): void {
  guestEpoch = epoch;
  if (epoch > logicalEpoch) logicalEpoch = epoch;
}

function recoveryOps(): GuestRecoveryOp[] {
  const journal = readGuestRecoveryOps();
  if (memoryRecoveryOps.length === 0) return journal;

  const seen = new Set(journal.map((op) => op.id));
  return [...journal, ...memoryRecoveryOps.filter((op) => !seen.has(op.id))].sort(
    compareGuestRecoveryOps,
  );
}

function recoveryPending(): boolean {
  return guestRecoveryPending() || memoryRecoveryOps.length > 0 || staleFlagSet();
}

function recoveredSnapshot(base: ProgressMap): ProgressMap {
  const ops = recoveryOps();
  return ops.length === 0 ? base : applyGuestRecoveryOps(base, ops);
}

function syncRecoverySignals(): void {
  syncGuestStaleFlag();
  if (memoryRecoveryOps.length > 0) {
    try {
      localStorage.setItem(GUEST_IDB_STALE_KEY, "1");
    } catch {
      // The in-memory op still covers this page lifetime.
    }
  }
}

function rememberRecoveryOp(op: GuestRecoveryOp): void {
  if (!appendGuestRecoveryOp(op) && !memoryRecoveryOps.some((existing) => existing.id === op.id)) {
    memoryRecoveryOps.push(op);
  }
  syncRecoverySignals();
}

function forgetRecoveryOp(id: string, committed?: GuestRecoveryOp): void {
  clearGuestRecoveryOp(id);
  const index = memoryRecoveryOps.findIndex((op) => op.id === id);
  if (index >= 0) memoryRecoveryOps.splice(index, 1);
  if (committed) {
    void retireSupersededRecoveryOpsLocked(committed).catch(() => {
      // Keep outstanding recovery entries if retirement cleanup fails.
      syncRecoverySignals();
    });
    for (let i = memoryRecoveryOps.length - 1; i >= 0; i--) {
      const op = memoryRecoveryOps[i];
      if (op.id === committed.id) continue;
      if (isGuestRecoveryOpNewer(op, committed)) continue;
      if (committed.replace) {
        memoryRecoveryOps.splice(i, 1);
        continue;
      }
      if (op.replace) {
        memoryRecoveryOps[i] = foldCommittedIntoReplacement(op, committed);
        continue;
      }
      const owned = new Set([
        ...Object.keys(committed.upserts),
        ...Object.keys(committed.patches),
        ...committed.deletes,
      ]);
      for (const recordId of owned) {
        delete op.upserts[recordId];
        delete op.patches[recordId];
      }
      op.deletes = op.deletes.filter((recordId) => !owned.has(recordId));
      if (
        Object.keys(op.upserts).length === 0 &&
        Object.keys(op.patches).length === 0 &&
        op.deletes.length === 0
      ) {
        memoryRecoveryOps.splice(i, 1);
      }
    }
  }
  syncRecoverySignals();
}

function forgetRecoveryOps(ids: Iterable<string>): void {
  const remove = new Set(ids);
  const committed = recoveryOps().filter((op) => remove.has(op.id));
  clearGuestRecoveryOps(remove);
  for (let i = memoryRecoveryOps.length - 1; i >= 0; i--) {
    if (remove.has(memoryRecoveryOps[i].id)) memoryRecoveryOps.splice(i, 1);
  }
  for (const op of committed) {
    void retireSupersededRecoveryOpsLocked(op).catch(() => {
      syncRecoverySignals();
    });
  }
  syncRecoverySignals();
}

function enqueueGuestWrite(task: () => Promise<void>): Promise<void> {
  const run = idbWriteChain.catch(() => {}).then(task);
  idbWriteChain = run.then(
    () => {},
    () => {},
  );
  return run;
}

function mergeLiveSnapshot(
  recovered: ProgressMap,
  before: ProgressMap,
  live: ProgressMap | null,
): ProgressMap {
  if (!live) return recovered;

  const merged: ProgressMap = { ...recovered };
  for (const id of new Set([
    ...Object.keys(before),
    ...Object.keys(live),
    ...Object.keys(recovered),
  ])) {
    if (!guestEntriesEqual(before[id], live[id])) {
      if (live[id]) merged[id] = live[id];
      else delete merged[id];
    }
  }
  return merged;
}

function announceGuestChange(): void {
  try {
    idbChannel?.postMessage("changed");
  } catch {
    // Other tabs will refresh on their next load.
  }
}

function listenForGuestChanges(): void {
  if (idbChannel || typeof BroadcastChannel === "undefined") return;
  try {
    idbChannel = new BroadcastChannel(GUEST_CHANNEL);
    idbChannel.onmessage = () => {
      void refreshGuestFromIndexedDb();
    };
  } catch {
    idbChannel = null;
  }
}

async function refreshGuestFromIndexedDb(): Promise<void> {
  const factory = getGuestIndexedDb();
  if (!factory || idbSnapshot === null) return;
  try {
    const db = await openGuestProgressDb(factory);
    const stored = await readGuestIndexedDb(db);
    if (stored.marker && idbSnapshot !== null) {
      syncLogicalEpoch(stored.marker.epoch);
      idbSnapshot = recoveredSnapshot(stored.progress);
      cache = null;
      notify();
    }
  } catch {
    // Keep the current snapshot if IndexedDB cannot be read.
  }
}

async function persistRecoveredProgress(
  db: IDBDatabase,
  base: ProgressMap,
  next: ProgressMap,
  replace: boolean,
  opIds: string[],
  onlyIfUnmarked = false,
): Promise<boolean> {
  const wrote = await writeGuestIndexedDb(db, {
    next,
    base,
    replace,
    onlyIfUnmarked,
    epoch: guestEpoch,
    recoveryOps: replace ? recoveryOps() : undefined,
  });
  if (wrote) {
    const latest = await readGuestIndexedDb(db);
    if (latest.marker) syncLogicalEpoch(latest.marker.epoch);
    forgetRecoveryOps(opIds);
  }
  return wrote;
}

/**
 * Load guest progress from IndexedDB, migrating the legacy localStorage value
 * on first run. Safe to call repeatedly; the work runs once per page load.
 */
export function initializeGuestProgress(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (idbLoad) return idbLoad;

  idbLoad = (async () => {
    const factory = getGuestIndexedDb();
    if (!factory) return;

    try {
      const db = await openGuestProgressDb(factory);
      const stored = await readGuestIndexedDb(db);
      if (stored.marker) syncLogicalEpoch(stored.marker.epoch);
      const legacy = parseLegacyGuestProgress(legacyRaw());
      const ops = recoveryOps();

      if (!stored.marker && legacy.present && !legacy.valid) {
        // Corrupted legacy data: keep it untouched for recovery and keep
        // using the legacy path instead of migrating an empty snapshot.
        return;
      }

      listenForGuestChanges();

      if (!stored.marker) {
        // First migration: the legacy copy is the only durable source, then
        // apply any journaled edits that landed while IndexedDB was opening.
        const legacyBase = legacy.valid ? legacy.progress : {};
        let next = applyGuestRecoveryOps(legacyBase, ops);
        if (hasPending()) next = applyPending(next);
        const wrote = await persistRecoveredProgress(
          db,
          stored.progress,
          next,
          true,
          ops.map((op) => op.id),
          true,
        );
        if (wrote) {
          idbSnapshot = next;
        } else {
          // Another tab migrated first. Keep that authoritative snapshot.
          const latest = await readGuestIndexedDb(db);
          idbSnapshot = applyGuestRecoveryOps(latest.progress, recoveryOps());
        }
      } else if (ops.length > 0 || hasPending() || pendingReset) {
        // Replay only the records owned by outstanding recovery operations.
        // Never replace IndexedDB with the full legacy snapshot.
        let next = applyGuestRecoveryOps(stored.progress, ops);
        if (hasPending()) next = applyPending(next);
        const replace = pendingReset || ops.some((op) => op.replace);
        try {
          await persistRecoveredProgress(
            db,
            stored.progress,
            next,
            replace,
            ops.map((op) => op.id),
          );
        } catch {
          // Keep serving the recovered records and leave the journal in place.
        }
        idbSnapshot = next;
      } else {
        // Existing IndexedDB data wins over the retained legacy copy.
        idbSnapshot = stored.progress;
        if (staleFlagSet() && !guestRecoveryPending()) syncGuestStaleFlag();
      }

      // Edits accepted while this load was in flight are journaled with
      // idbSnapshot still unset. Replay only those records onto the snapshot
      // that just became authoritative.
      const lateOps = recoveryOps();
      if (lateOps.length > 0 && idbSnapshot !== null) {
        await enqueueGuestWrite(async () => {
          // Diff against the durable IndexedDB snapshot. idbSnapshot may
          // already contain unpersisted recovery edits from an earlier path.
          const storedNow = await readGuestIndexedDb(db);
          const before = storedNow.marker ? storedNow.progress : (idbSnapshot ?? {});
          const liveBefore = idbSnapshot;
          const outstanding = recoveryOps();
          if (outstanding.length === 0) return;
          const next = applyGuestRecoveryOps(before, outstanding);
          try {
            await persistRecoveredProgress(
              db,
              before,
              next,
              outstanding.some((op) => op.replace),
              outstanding.map((op) => op.id),
            );
            idbSnapshot = recoveredSnapshot(
              mergeLiveSnapshot(next, liveBefore ?? before, idbSnapshot),
            );
          } catch {
            // Keep the recovered view for synchronous reads and leave the
            // journal in place until a later write persists the edit.
            idbSnapshot = recoveredSnapshot(before);
          }
        });
      }

      cache = null;
      view = null;
      notify();
    } catch {
      // IndexedDB unavailable or migration failed: keep legacy behaviour.
      idbSnapshot = null;
    }
  })();

  return idbLoad;
}

/** Resolves once the guest IndexedDB migration/load has finished. */
export function whenGuestProgressReady(): Promise<void> {
  return initializeGuestProgress();
}

/**
 * Latest guest progress, regardless of whether an account is signed in.
 * Used by the sign-in guest import so it sees edits saved after migration,
 * even when the retained legacy localStorage copy is older.
 */
export async function readGuestProgress(): Promise<ProgressMap> {
  await initializeGuestProgress();
  await idbWriteChain.catch(() => {});

  const factory = getGuestIndexedDb();
  if (factory) {
    try {
      const stored = await readGuestIndexedDb(await openGuestProgressDb(factory));
      if (stored.marker) {
        const recovered = recoveredSnapshot(stored.progress);
        return hasPending() ? applyPending(recovered) : recovered;
      }
    } catch {
      // Fall through to the in-memory or legacy snapshot.
    }
  }

  if (idbSnapshot !== null) {
    const recovered = recoveredSnapshot(idbSnapshot);
    return hasPending() ? applyPending(recovered) : recovered;
  }

  return snapshot();
}

function persistGuestToIndexedDb(base: ProgressMap, next: ProgressMap, replace: boolean): void {
  const factory = getGuestIndexedDb();
  const shouldJournal = Boolean(factory) || idbSnapshot !== null || recoveryPending();

  if (shouldJournal && !lastJournaledOp) {
    lastJournaledOp = makeGuestRecoveryOp(base, next, replace, logicalEpoch);
    rememberRecoveryOp(lastJournaledOp);
    if (replace) logicalEpoch += 1;
  }

  const committed = lastJournaledOp;

  if (idbSnapshot !== null) {
    idbSnapshot = next;
  }

  if (!factory || idbSnapshot === null || !committed) {
    if (shouldJournal) {
      cache = null;
      notify();
      announceGuestChange();
    }
    return;
  }

  void enqueueGuestWrite(async () => {
    try {
      const db = await openGuestProgressDb(factory);
      const stamped = await stampGuestRecoveryOp(committed);
      lastJournaledOp = stamped;
      const outstanding = recoveryOps();
      const outstandingReplace = outstanding.some(
        (op) => op.replace && op.id !== stamped.id && !isGuestRecoveryOpNewer(op, stamped),
      );
      const writeReplace = replace || outstandingReplace;
      const wrote = await writeGuestIndexedDb(db, {
        next,
        base,
        replace: writeReplace,
        epoch: stamped.epoch,
        recoveryOps: writeReplace ? outstanding : undefined,
      });
      if (!wrote) {
        // Fenced by a newer reset epoch, or skipped. Drop the stale op.
        forgetRecoveryOp(stamped.id, stamped);
        announceGuestChange();
        return;
      }
      const latest = await readGuestIndexedDb(db);
      if (latest.marker) syncLogicalEpoch(latest.marker.epoch);
      forgetRecoveryOp(stamped.id, stamped);
      if (writeReplace) {
        for (const op of recoveryOps()) {
          if (op.replace && !isGuestRecoveryOpNewer(op, stamped)) {
            forgetRecoveryOp(op.id, op);
          }
        }
      }
      announceGuestChange();
    } catch {
      // Leave this operation in the journal so the next load can replay
      // only the records it owns.
      syncRecoverySignals();
      cache = null;
      notify();
      announceGuestChange();
    }
  });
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

  if (idbSnapshot !== null) {
    const stored = recoveryPending() ? recoveredSnapshot(idbSnapshot) : idbSnapshot;
    return (cache = stored);
  }

  void initializeGuestProgress();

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

function writeLegacyMirror(base: ProgressMap, next: ProgressMap, replace: boolean): void {
  if (replace) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return;
  }

  // Non-replacement writes patch only the changed records so another tab's
  // unrelated legacy edits are preserved. The legacy key is a migration
  // backup and IndexedDB-unavailable fallback, not bidirectional sync.
  const current = parseLegacyGuestProgress(legacyRaw());
  const merged: ProgressMap = current.valid ? { ...current.progress } : { ...base };

  for (const id of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (!guestEntriesEqual(base[id], next[id])) {
      if (next[id]) merged[id] = next[id];
      else delete merged[id];
    }
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
}

function commit(whiteboardChange?: { id: string; whiteboard: string }): boolean {
  if (!isBrowser()) return false;
  if (!whiteboardChange && !hasPending()) return true;

  cache = null;
  const base = read();
  const updated = applyPending(base);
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

  const replace = pendingReset;
  const factory = getGuestIndexedDb();
  const shouldJournal = Boolean(factory) || idbSnapshot !== null || recoveryPending();

  // Persist recovery intent before the legacy mirror so a later quota failure
  // cannot leave a successful localStorage save without a durable patch.
  if (shouldJournal) {
    lastJournaledOp = makeGuestRecoveryOp(base, next, replace, logicalEpoch);
    rememberRecoveryOp(lastJournaledOp);
    if (replace) logicalEpoch += 1;
  } else {
    lastJournaledOp = null;
  }

  let legacySaved = true;
  try {
    writeLegacyMirror(base, next, replace);
  } catch {
    legacySaved = false;
  }

  if (!legacySaved) {
    // Preserve other pending guest edits. The whiteboard editor retains its own unsaved draft.
    // Journal the patch and mirror it to IndexedDB when possible so a later
    // load can recover the edit even if the legacy copy could not be written.
    persistGuestToIndexedDb(base, next, replace);
    notify();
    return false;
  }

  // Record recovery intent before queueing the IndexedDB write. The legacy
  // localStorage value is a migration backup and offline fallback copy.
  persistGuestToIndexedDb(base, next, replace);

  cache = next;
  pending.clear();
  pendingReset = false;
  view = null;
  notify();
  return true;
}

async function guestWhiteboardPersisted(id: string, whiteboard: string): Promise<boolean> {
  await idbWriteChain.catch(() => {});
  const factory = getGuestIndexedDb();
  if (!factory) return false;

  try {
    const stored = await readGuestIndexedDb(await openGuestProgressDb(factory));
    return stored.progress[id]?.whiteboard === whiteboard;
  } catch {
    return false;
  }
}

function cancelUnpersistedRecoveryOp(op: GuestRecoveryOp | null): void {
  if (!op) return;
  forgetRecoveryOp(op.id);
  if (idbSnapshot !== null) {
    cache = null;
  }
}

async function saveGuestWhiteboard(id: string, whiteboard: string): Promise<boolean> {
  const write = async () => {
    const saved = commit({ id, whiteboard });
    if (saved) return true;
    // Capture this drawing's recovery op before any await so a later commit
    // cannot replace the module-level journal pointer.
    const failedOp = lastJournaledOp;
    // Legacy mirror was full. Report success only when IndexedDB actually
    // holds the drawing, so a rejected save cannot appear later unannounced.
    const persisted = await guestWhiteboardPersisted(id, whiteboard);
    if (!persisted) {
      // Discard must be able to drop a drawing the editor was told failed.
      cancelUnpersistedRecoveryOp(failedOp);
    }
    return persisted;
  };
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
): boolean {
  if (cloud) {
    const current = cloud.getSnapshot().progress[id];

    const existing = current ? { ...defaultEntry(), ...current } : defaultEntry();

    const changes = typeof patch === "function" ? patch(existing) : patch;

    return cloud.patch(id, changes);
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
  return true;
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
    update(id, (entry) => setRevision(!entry.needsRevision));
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
  if (
    event.key !== null &&
    event.key !== STORAGE_KEY &&
    event.key !== GUEST_IDB_STALE_KEY &&
    !isGuestRecoveryStorageKey(event.key)
  ) {
    return;
  }

  cache = null;

  if (idbSnapshot !== null) {
    // Another tab saved guest progress or switched to journal recovery.
    // Refresh IndexedDB and overlay only outstanding recovery records.
    void refreshGuestFromIndexedDb();
  }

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
    function apply(id: string, patch: EntryPatch): boolean {
      return ready && update(id, patch, repository);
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
        apply(id, (entry) => setRevision(!entry.needsRevision));
      },

      markCompleted(id: string): void {
        apply(id, (entry) => ({
          completed: true,
          completedAt: entry.completedAt ?? new Date().toISOString(),
        }));
      },
      flagForRevision(id: string): boolean {
        return apply(id, setRevision(true));
      },
      markReviewed(id: string, rating: Rating): boolean {
        return apply(id, (entry) => rateRevision(entry, rating));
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
