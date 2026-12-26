import { parseWhiteboard } from "../whiteboard";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { AuthContext } from "../auth/auth-context";

import {
  attachCloudProgress,
  ProgressAccessContext,
  readGuestProgress,
  STORAGE_KEY,
  type ProgressEntry,
  type ProgressMap,
} from "../progress-store";

import type { ProgressPatch } from "./progress.types";

import {
  createBrowserProgressRepository,
  type BrowserProgressRepository,
  type BrowserProgressSnapshot,
} from "./browser-repository";

import { supabaseProgressTransport } from "./progress-transport";

const GUEST_MIGRATED_KEY = "dsa-studio:guest-migrated-v1";

interface Binding {
  userId: string;
  repository: BrowserProgressRepository;
}

interface ProgressSyncProviderProps {
  children: (syncStatus: ReactNode) => ReactNode;
}

function subscribeEmpty(): () => void {
  return () => {};
}

function getEmptySnapshot(): null {
  return null;
}

interface SyncStatusProps {
  repository: BrowserProgressRepository | null;
  state: BrowserProgressSnapshot | null;
}

function SyncStatus({ repository, state }: SyncStatusProps) {
  const auth = useContext(AuthContext);

  const [signOutError, setSignOutError] = useState<string | null>(null);

  const busy = state?.status === "syncing";

  const transientInitialSyncFailure =
    !state?.ready &&
    state?.pending === 0 &&
    Boolean(state?.error) &&
    !state?.storageWarning &&
    !signOutError;

  if (transientInitialSyncFailure) {
    return null;
  }

  async function signOut() {
    setSignOutError(null);

    try {
      await auth?.signOut();
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : "Unable to sign out.");
    }
  }

  const message = !state?.ready
    ? state?.offline
      ? "Offline: no saved account progress is available on this device."
      : (state?.error ?? "Loading account progress...")
    : (state.error ??
      (state.offline
        ? "Offline: changes will sync when you reconnect."
        : state.pending > 0
          ? `${state.pending} pending progress change(s).`
          : busy
            ? "Synchronizing progress..."
            : null));

  if (!message && !state?.storageWarning && !signOutError) {
    return null;
  }

  return (
    <section
      aria-label="Progress synchronization"
      className="mb-3 rounded-lg border border-border/70 bg-card px-3 py-2 text-sm"
    >
      {message && <p role="status">{message}</p>}

      {!state?.ready && (
        <p className="mt-1 text-muted-foreground">
          Learning pages remain available. Progress editing will become available when account
          progress loads.
        </p>
      )}

      {state?.storageWarning && <p role="alert">{state.storageWarning}</p>}

      <div className="flex flex-wrap gap-2">
        {(!state?.ready || state.error || state.pending > 0 || state.storageWarning) && (
          <button
            type="button"
            className="mt-2 rounded border px-3 py-1"
            disabled={!repository || busy || state?.offline}
            onClick={() => void repository?.sync()}
          >
            Retry sync
          </button>
        )}

        {!state?.ready && (
          <button
            type="button"
            className="mt-2 rounded border px-3 py-1"
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        )}
      </div>

      {signOutError && <p role="alert">{signOutError}</p>}
    </section>
  );
}

export function ProgressSyncProvider({ children }: ProgressSyncProviderProps) {
  const auth = useContext(AuthContext);

  if (!auth) {
    throw new Error("ProgressSyncProvider requires AuthProvider.");
  }

  const userId = auth.status === "authenticated" ? (auth.user?.id ?? null) : null;

  const [binding, setBinding] = useState<Binding | null>(null);
  const migratedUsersRef = useRef(new Set<string>());

  useEffect(() => {
    if (!userId) {
      setBinding(null);
      return;
    }

    const repository = createBrowserProgressRepository({
      userId,
      transport: supabaseProgressTransport,
    });

    const detach = attachCloudProgress(repository);

    repository.start();

    setBinding({
      userId,
      repository,
    });

    return () => {
      detach();
      repository.dispose();
    };
  }, [userId]);

  // Do not expose the previous account's repository
  // during an authentication transition.
  const repository = userId && binding?.userId === userId ? binding.repository : null;

  const state = useSyncExternalStore<BrowserProgressSnapshot | null>(
    repository?.subscribe ?? subscribeEmpty,
    repository?.getSnapshot ?? getEmptySnapshot,
    getEmptySnapshot,
  );

  useEffect(() => {
    if (!binding || !state?.hasSynced || state.offline || state.status !== "idle") {
      return;
    }

    let cancelled = false;

    void (async () => {
      // Only migrate when cloud has zero records (first sign-in scenario).
      if (Object.keys(state.progress).length !== 0) {
        return;
      }

      const { userId: uid, repository: repo } = binding;

      // Skip if already migrated for this account.
      // The flag stores a JSON array of userIds so multiple accounts on the
      // same browser each get their own migration record.
      let migratedIds: string[] = [];
      try {
        const raw = localStorage.getItem(GUEST_MIGRATED_KEY);
        if (raw) migratedIds = JSON.parse(raw) as string[];
        if (!Array.isArray(migratedIds)) migratedIds = [];
      } catch {
        migratedIds = [];
      }
      if (migratedUsersRef.current.has(uid) || migratedIds.includes(uid)) return;

      let guestMap: ProgressMap;
      try {
        // Guest progress lives in IndexedDB after the #38 migration. The legacy
        // localStorage copy is retained for recovery but may be older.
        guestMap = await readGuestProgress();
        if (cancelled) return;
      } catch {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return;
          const parsed: unknown = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
          guestMap = parsed as ProgressMap;
        } catch {
          return;
        }
      }

      if (cancelled) return;

      // Persist the migration decision only after the guest snapshot is in
      // hand, so an interrupted read cannot consume the one-time import.
      // A storage failure still skips automatic import to avoid re-imports.
      try {
        localStorage.setItem(GUEST_MIGRATED_KEY, JSON.stringify([...migratedIds, uid]));
      } catch {
        // Storage may be full or restricted; skip automatic import when the
        // migration decision cannot be persisted.
        return;
      }

      // Mark migrated in memory to prevent double-run if the effect fires again
      // before the state reflects the enqueued patches.
      migratedUsersRef.current.add(uid);

      if (!guestMap || Object.keys(guestMap).length === 0) return;

      for (const [problemId, entry] of Object.entries(guestMap)) {
        if (!entry || typeof entry !== "object") continue;
        const e = entry as ProgressEntry;
        const board = typeof e.whiteboard === "string" ? parseWhiteboard(e.whiteboard) : null;
        const hasDrawing = Boolean(board?.length);
        // Skip default/empty entries — nothing worth migrating.
        if (!e.completed && !e.bookmarked && !e.needsRevision && !e.notes?.trim() && !hasDrawing) {
          continue;
        }
        const patch: ProgressPatch = {};
        if (e.completed !== undefined) patch.completed = e.completed;
        if (e.bookmarked !== undefined) patch.bookmarked = e.bookmarked;
        if (e.needsRevision !== undefined) patch.needsRevision = e.needsRevision;
        if (e.notes !== undefined) patch.notes = e.notes;
        if (hasDrawing) patch.whiteboard = e.whiteboard;
        if (e.completedAt !== undefined) patch.completedAt = e.completedAt;
        if (e.nextReviewAt !== undefined) patch.nextReviewAt = e.nextReviewAt;
        if (e.interval !== undefined) patch.interval = e.interval;
        if (e.easeFactor !== undefined) patch.easeFactor = e.easeFactor;
        if (e.lastRevisedAt !== undefined) patch.lastRevisedAt = e.lastRevisedAt;
        repo.patch(problemId, patch);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [state, binding]);

  const isGuest = !userId && auth.status !== "loading" && auth.status !== "authenticated";

  const ready = isGuest || Boolean(repository && state?.ready);

  const owner = isGuest ? "guest" : userId ? `account:${userId}` : "loading";

  return (
    <ProgressAccessContext.Provider
      value={{
        owner,
        ready,
        repository,
      }}
    >
      {children(isGuest ? null : <SyncStatus key={owner} repository={repository} state={state} />)}
    </ProgressAccessContext.Provider>
  );
}
