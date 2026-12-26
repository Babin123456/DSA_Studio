import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GUEST_IDB_RECOVERY_KEY,
  GUEST_IDB_STALE_KEY,
  GUEST_PROGRESS_DB_NAME,
  appendGuestRecoveryOp,
  applyGuestRecoveryOps,
  allocateGuestRecoveryOrder,
  clearGuestRecoveryOp,
  compareGuestRecoveryOps,
  guestRecoveryPending,
  makeGuestRecoveryOp,
  retireSupersededRecoveryOps,
  openGuestProgressDb,
  parseLegacyGuestProgress,
  readGuestIndexedDb,
  readGuestRecoveryOps,
  resetGuestProgressDbConnection,
  writeGuestIndexedDb,
} from "../src/lib/progress/guest-progress-indexeddb";
import type { ProgressEntry } from "../src/lib/progress-store";

const LEGACY_KEY = "dsa-sheet-progress-v1";

// ---------------------------------------------------------------------------
// Minimal in-memory IndexedDB fake (jsdom has no IndexedDB implementation).
// Supports the subset used by the guest progress adapter: open/upgrade,
// readonly and readwrite transactions, get/getAll/getAllKeys/put/delete, and
// commit/abort events delivered asynchronously.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

interface FakeOptions {
  failOpen?: boolean;
  failWrites?: boolean;
  failReads?: boolean;
  holdWrites?: boolean;
}

function createFakeIndexedDb(options: FakeOptions = {}) {
  const stores = new Map<string, Map<string, Row>>();
  let created = false;
  const held: Array<{ resume: () => void; abort: () => void }> = [];
  const control = {
    failWrites: options.failWrites ?? false,
    failReads: options.failReads ?? false,
    failWritesRemaining: 0,
    holdWrites: options.holdWrites ?? false,
    writes: 0,
    releaseWrites() {
      control.holdWrites = false;
      while (held.length) held.shift()?.resume();
    },
    abortHeldWrites() {
      control.holdWrites = false;
      while (held.length) held.shift()?.abort();
    },
  };

  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore(name: string) {
      stores.set(name, new Map());
      return {};
    },
    close() {},
    onversionchange: null,
    onclose: null,
    transaction(names: string | string[], mode: IDBTransactionMode = "readonly") {
      const list = Array.isArray(names) ? names : [names];
      const backup = new Map(list.map((n) => [n, new Map(stores.get(n) ?? [])]));
      const pending: Array<() => void> = [];
      let aborted = false;
      let finished = false;

      const tx: {
        error: unknown;
        oncomplete: null | (() => void);
        onabort: null | (() => void);
        abort(): void;
        objectStore(name: string): unknown;
      } = {
        error: null,
        oncomplete: null,
        onabort: null,
        abort() {
          aborted = true;
        },
        objectStore(name: string) {
          const data = () => stores.get(name)!;
          function req<T>(fn: () => T) {
            const request: Record<string, unknown> = { result: undefined, error: null };
            pending.push(() => {
              if (aborted) return;
              try {
                request.result = fn();
                (request.onsuccess as undefined | (() => void))?.();
              } catch (error) {
                request.error = error;
                aborted = true;
                tx.error = error;
                (request.onerror as undefined | (() => void))?.();
              }
            });
            return request;
          }
          return {
            get: (key: string) =>
              req(() => {
                if (control.failReads) {
                  aborted = true;
                  tx.error = new Error("read failed");
                  throw tx.error;
                }
                const v = data().get(key);
                return v === undefined ? undefined : structuredClone(v);
              }),
            getAll: () =>
              req(() => {
                if (control.failReads) {
                  aborted = true;
                  tx.error = new Error("read failed");
                  throw tx.error;
                }
                return [...data().values()].map((v) => structuredClone(v));
              }),
            getAllKeys: () => req(() => [...data().keys()]),
            put: (value: Row, key?: string) =>
              req(() => {
                if (mode === "readwrite") control.writes++;
                if (
                  (control.failWrites || control.failWritesRemaining > 0) &&
                  mode === "readwrite"
                ) {
                  if (control.failWritesRemaining > 0) control.failWritesRemaining--;
                  aborted = true;
                  tx.error = new Error("QuotaExceededError");
                  return undefined;
                }
                const k = key ?? String(value.problemId);
                data().set(k, structuredClone(value));
                return k;
              }),
            delete: (key: string) =>
              req(() => {
                data().delete(key);
                return undefined;
              }),
          };
        },
      };

      const step = () => {
        if (finished) return;
        if (mode === "readwrite" && control.holdWrites) {
          held.push({
            resume: () => setTimeout(step, 0),
            abort: () => {
              aborted = true;
              setTimeout(step, 0);
            },
          });
          return;
        }
        if (aborted) {
          finished = true;
          for (const [n, m] of backup) stores.set(n, m);
          tx.onabort?.();
          return;
        }
        const next = pending.shift();
        if (next) {
          next();
          setTimeout(step, 0);
          return;
        }
        finished = true;
        tx.oncomplete?.();
      };
      setTimeout(step, 0);
      return tx;
    },
  };

  const factory = {
    open() {
      const request: Record<string, unknown> = { result: db, error: null };
      setTimeout(() => {
        if (options.failOpen) {
          request.error = new Error("SecurityError");
          (request.onerror as undefined | (() => void))?.();
          return;
        }
        if (!created) {
          created = true;
          (request.onupgradeneeded as undefined | (() => void))?.();
        }
        (request.onsuccess as undefined | (() => void))?.();
      }, 0);
      return request;
    },
  };

  function dump() {
    const meta = stores.get("meta")?.get("guest") as { ids: string[] } | undefined;
    const progress: Record<string, ProgressEntry> = {};
    for (const id of meta?.ids ?? []) {
      const row = stores.get("progress")?.get(id) as { entry: ProgressEntry } | undefined;
      if (row) progress[id] = row.entry;
    }
    return { marker: meta ?? null, progress };
  }

  function seed(progress: Record<string, Partial<ProgressEntry>>) {
    created = true;
    const p = new Map<string, Row>();
    for (const [id, e] of Object.entries(progress)) {
      p.set(id, { problemId: id, entry: { ...e } });
    }
    stores.set("progress", p);
    stores.set(
      "meta",
      new Map([
        [
          "guest",
          { version: 1, migratedAt: "2026-01-01T00:00:00.000Z", ids: Object.keys(progress) },
        ],
      ]),
    );
  }

  return { factory, control, dump, seed, stores };
}

type Fake = ReturnType<typeof createFakeIndexedDb>;

let fake: Fake;

function installIndexedDb(options: FakeOptions = {}) {
  fake = createFakeIndexedDb(options);
  Object.defineProperty(globalThis, "indexedDB", {
    value: fake.factory,
    configurable: true,
    writable: true,
  });
}

function removeIndexedDb() {
  Object.defineProperty(globalThis, "indexedDB", {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

let tabs = 0;
async function openTab() {
  return import("../src/lib/progress-store.ts?guest-idb=" + ++tabs);
}

async function settle(store: {
  whenGuestProgressReady(): Promise<void>;
  readGuestProgress?: () => Promise<unknown>;
}) {
  await store.whenGuestProgressReady();
  if (store.readGuestProgress) await store.readGuestProgress();
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
}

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

const legacy = () => JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "null");

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  resetGuestProgressDbConnection();
  installIndexedDb();
});

afterEach(() => {
  vi.restoreAllMocks();
  removeIndexedDb();
});

describe("legacy parsing", () => {
  it("normalizes partially valid entries and drops unusable ones", () => {
    const result = parseLegacyGuestProgress(
      JSON.stringify({
        a: { completed: true },
        b: "broken",
        c: { notes: 42, bookmarked: true },
        "": { completed: true },
      }),
    );
    expect(result.valid).toBe(true);
    expect(Object.keys(result.progress).sort()).toEqual(["a", "c"]);
    expect(result.progress.a).toEqual(entry({ completed: true }));
    expect(result.progress.c).toEqual(entry({ bookmarked: true }));
  });

  it("reports malformed JSON and non-object values as invalid", () => {
    expect(parseLegacyGuestProgress("{nope").valid).toBe(false);
    expect(parseLegacyGuestProgress("[1,2]").valid).toBe(false);
    expect(parseLegacyGuestProgress(null).present).toBe(false);
  });
});

describe("guest progress migration to IndexedDB", () => {
  it("migrates existing localStorage progress and preserves every field", async () => {
    const full = entry({
      completed: true,
      bookmarked: true,
      needsRevision: true,
      notes: "remember the invariant",
      whiteboard: '{"strokes":[]}',
      completedAt: "2026-05-01T10:00:00.000Z",
      lastRevisedAt: "2026-06-01T10:00:00.000Z",
    });
    const raw = JSON.stringify({ "two-sum": full, "binary-search": { bookmarked: true } });
    localStorage.setItem(LEGACY_KEY, raw);

    const store = await openTab();
    expect(store.getEntry("two-sum").notes).toBe("remember the invariant");
    await settle(store);

    const stored = fake.dump();
    expect(stored.marker).not.toBeNull();
    expect(stored.progress["two-sum"]).toEqual(full);
    expect(stored.progress["binary-search"]).toEqual(entry({ bookmarked: true }));
    expect(localStorage.getItem(LEGACY_KEY)).toBe(raw);
    expect(store.getAllProgress()["two-sum"]).toEqual(full);
  });

  it("shows legacy progress synchronously before IndexedDB finishes loading", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { completed: true } }));
    const store = await openTab();
    expect(store.getAllProgress().x.completed).toBe(true);
    await settle(store);
    expect(store.getAllProgress().x.completed).toBe(true);
  });

  it("handles a first-time visitor with no stored progress", async () => {
    const store = await openTab();
    await settle(store);
    expect(store.getAllProgress()).toEqual({});
    expect(fake.dump().marker).not.toBeNull();

    store.progressRepo.toggleCompleted("x");
    await settle(store);
    expect(fake.dump().progress.x.completed).toBe(true);
    expect(legacy().x.completed).toBe(true);
  });

  it("prefers existing IndexedDB data over a stale legacy copy", async () => {
    fake.seed({ x: entry({ notes: "from indexeddb", completed: true }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "stale legacy" }, y: {} }));

    const store = await openTab();
    await settle(store);
    expect(store.getEntry("x").notes).toBe("from indexeddb");
    expect(store.getAllProgress().y).toBeUndefined();
    expect(fake.dump().progress.x.notes).toBe("from indexeddb");
  });

  it("is idempotent across repeated initializations and reloads", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { completed: true } }));
    const first = await openTab();
    await settle(first);
    await first.initializeGuestProgress();
    await first.initializeGuestProgress();
    first.progressRepo.toggleBookmarked("x");
    await settle(first);

    const second = await openTab();
    await settle(second);
    expect(second.getEntry("x")).toEqual(entry({ completed: true, bookmarked: true }));
    expect(Object.keys(fake.dump().progress)).toEqual(["x"]);
  });

  it("does not migrate or overwrite corrupted legacy data", async () => {
    localStorage.setItem(LEGACY_KEY, "{not json");
    const store = await openTab();
    await settle(store);
    expect(store.getAllProgress()).toEqual({});
    expect(fake.dump().marker).toBeNull();
    expect(localStorage.getItem(LEGACY_KEY)).toBe("{not json");
  });

  it("falls back to localStorage when IndexedDB cannot be opened", async () => {
    installIndexedDb({ failOpen: true });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { completed: true } }));
    const store = await openTab();
    await settle(store);
    store.progressRepo.toggleBookmarked("x");
    await settle(store);
    expect(legacy().x).toMatchObject({ completed: true, bookmarked: true });
    expect(store.getEntry("x").bookmarked).toBe(true);
  });

  it("falls back to localStorage when IndexedDB is unavailable", async () => {
    removeIndexedDb();
    const store = await openTab();
    store.progressRepo.toggleCompleted("x");
    await settle(store);
    expect(legacy().x.completed).toBe(true);
  });
});

describe("guest progress operations after migration", () => {
  it("persists toggles, notes and whiteboards to IndexedDB", async () => {
    const store = await openTab();
    await settle(store);
    store.progressRepo.toggleCompleted("x");
    store.progressRepo.toggleNeedsRevision("x");
    store.progressRepo.setNotes("y", "note y");
    await settle(store);
    expect(await store.progressRepo.setWhiteboard("y", "board")).toBe(true);
    await settle(store);

    const stored = fake.dump().progress;
    expect(stored.x.completed).toBe(true);
    expect(stored.x.needsRevision).toBe(true);
    expect(stored.x.completedAt).toBeTruthy();
    expect(stored.y.notes).toBe("note y");
    expect(stored.y.whiteboard).toBe("board");
  });

  it("keeps edits made before IndexedDB finished loading", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { completed: true } }));
    const store = await openTab();
    store.progressRepo.setNotes("y", "early edit");
    await new Promise((r) => setTimeout(r, 150));
    await settle(store);
    expect(store.getEntry("x").completed).toBe(true);
    expect(store.getEntry("y").notes).toBe("early edit");
    expect(fake.dump().progress.y.notes).toBe("early edit");
  });

  it("supports merge and replace imports", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ keep: { notes: "old" } }));
    const store = await openTab();
    await settle(store);
    store.progressRepo.importProgress({ added: entry({ notes: "new" }) }, "merge");
    await settle(store);
    expect(Object.keys(fake.dump().progress).sort()).toEqual(["added", "keep"]);

    store.progressRepo.importProgress({ only: entry({ completed: true }) }, "replace");
    await settle(store);
    expect(Object.keys(fake.dump().progress)).toEqual(["only"]);
    expect(Object.keys(store.getAllProgress())).toEqual(["only"]);
  });

  it("resetAll clears IndexedDB progress and later edits survive", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { completed: true } }));
    const store = await openTab();
    await settle(store);
    store.progressRepo.resetAll();
    store.progressRepo.toggleBookmarked("y");
    await settle(store);
    expect(Object.keys(fake.dump().progress)).toEqual(["y"]);
    const reloaded = await openTab();
    await settle(reloaded);
    expect(Object.keys(reloaded.getAllProgress())).toEqual(["y"]);
  });

  it("reads migrated progress after reload even if the legacy copy was removed", async () => {
    const store = await openTab();
    await settle(store);
    store.progressRepo.toggleCompleted("x");
    await settle(store);
    localStorage.removeItem(LEGACY_KEY);

    const reloaded = await openTab();
    await settle(reloaded);
    expect(reloaded.getEntry("x").completed).toBe(true);
  });
});

describe("IndexedDB transaction failures", () => {
  it("keeps legacy behaviour when the migration transaction fails", async () => {
    installIndexedDb({ failWrites: true });
    const raw = JSON.stringify({ x: { completed: true } });
    localStorage.setItem(LEGACY_KEY, raw);
    const store = await openTab();
    await settle(store);
    expect(store.getEntry("x").completed).toBe(true);
    store.progressRepo.toggleBookmarked("x");
    await settle(store);
    expect(legacy().x.bookmarked).toBe(true);
    expect(fake.dump().marker).toBeNull();
  });

  it("recovers a save whose IndexedDB write failed from the legacy copy", async () => {
    const store = await openTab();
    await settle(store);
    fake.control.failWrites = true;
    store.progressRepo.toggleCompleted("x");
    await settle(store);
    expect(legacy().x.completed).toBe(true);
    expect(localStorage.getItem(GUEST_IDB_STALE_KEY)).toBe("1");

    fake.control.failWrites = false;
    const reloaded = await openTab();
    await settle(reloaded);
    expect(reloaded.getEntry("x").completed).toBe(true);
    expect(fake.dump().progress.x.completed).toBe(true);
    expect(localStorage.getItem(GUEST_IDB_STALE_KEY)).toBeNull();
    expect(guestRecoveryPending()).toBe(false);
  });

  it("recovers a queued edit after close-and-reopen before IndexedDB commits", async () => {
    fake.seed({ x: entry({ completed: true, notes: "kept" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { completed: true, notes: "kept" } }));

    const store = await openTab();
    await settle(store);

    fake.control.holdWrites = true;
    store.progressRepo.setNotes("y", "queued before close");
    await new Promise((r) => setTimeout(r, 80));

    expect(legacy().y.notes).toBe("queued before close");
    expect(guestRecoveryPending()).toBe(true);
    expect(fake.dump().progress.y).toBeUndefined();

    // Simulate tab/process teardown: abort the queued write without committing it.
    fake.control.abortHeldWrites();
    vi.resetModules();

    const reloaded = await openTab();
    await settle(reloaded);

    expect(reloaded.getEntry("x").notes).toBe("kept");
    expect(reloaded.getEntry("y").notes).toBe("queued before close");
    expect(fake.dump().progress.y.notes).toBe("queued before close");
    expect(guestRecoveryPending()).toBe(false);
  });

  it("replays only journaled records and keeps unrelated newer IndexedDB writes", async () => {
    fake.seed({
      x: entry({ notes: "newer indexeddb x" }),
      y: entry({ notes: "old y" }),
    });
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({
        x: { notes: "stale legacy x" },
        y: { notes: "recovered y" },
      }),
    );
    localStorage.setItem(
      GUEST_IDB_RECOVERY_KEY,
      JSON.stringify({
        version: 1,
        ops: [
          {
            id: "guest-op-y",
            replace: false,
            upserts: { y: entry({ notes: "recovered y" }) },
            deletes: [],
          },
        ],
      }),
    );
    localStorage.setItem(GUEST_IDB_STALE_KEY, "1");

    const store = await openTab();
    await settle(store);

    expect(store.getEntry("x").notes).toBe("newer indexeddb x");
    expect(store.getEntry("y").notes).toBe("recovered y");
    expect(fake.dump().progress.x.notes).toBe("newer indexeddb x");
    expect(fake.dump().progress.y.notes).toBe("recovered y");
  });

  it("still saves to IndexedDB when the legacy localStorage mirror is full", async () => {
    const store = await openTab();
    await settle(store);
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      k: string,
      v: string,
    ) {
      if (k === LEGACY_KEY) throw new Error("QuotaExceededError");
      return original.call(this, k, v);
    });
    store.progressRepo.setNotes("x", "saved in idb");
    await settle(store);
    expect(fake.dump().progress.x.notes).toBe("saved in idb");
    expect(store.getEntry("x").notes).toBe("saved in idb");
  });
});

describe("guest import on sign-in", () => {
  it("returns the latest guest edits from IndexedDB even if the legacy copy is older", async () => {
    const store = await openTab();
    await settle(store);
    store.progressRepo.setNotes("x", "latest");
    await settle(store);
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "older" } }));
    const guest = await store.readGuestProgress();
    expect(guest.x.notes).toBe("latest");
  });

  it("honors recovery authority instead of a stale in-memory snapshot", async () => {
    const store = await openTab();
    await settle(store);
    store.progressRepo.setNotes("x", "pre-reset note");
    await settle(store);

    fake.control.failWrites = true;
    store.progressRepo.resetAll();
    await settle(store);
    expect(legacy()).toEqual({});

    const guest = await store.readGuestProgress();
    expect(guest.x).toBeUndefined();
    expect(Object.keys(guest)).toEqual([]);
  });
});

describe("incremental IndexedDB verification", () => {
  it("does not fail a write because another tab changed an unrelated record", async () => {
    fake.seed({
      x: entry({ notes: "tab-a x" }),
      y: entry({ notes: "old y" }),
    });

    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    await writeGuestIndexedDb(db, {
      base: {
        x: entry({ notes: "stale x" }),
        y: entry({ notes: "old y" }),
      },
      next: {
        x: entry({ notes: "stale x" }),
        y: entry({ notes: "tab-b y" }),
      },
    });

    const stored = await readGuestIndexedDb(db);
    expect(stored.progress.x.notes).toBe("tab-a x");
    expect(stored.progress.y.notes).toBe("tab-b y");
  });
});

describe("recovery journal integrity", () => {
  it("keeps another tab's uncommitted op when clearing a committed op", () => {
    const first = makeGuestRecoveryOp({}, { x: entry({ notes: "tab-a" }) }, false);
    const second = makeGuestRecoveryOp({}, { y: entry({ notes: "tab-b" }) }, false);
    expect(appendGuestRecoveryOp(first)).toBe(true);
    expect(appendGuestRecoveryOp(second)).toBe(true);

    clearGuestRecoveryOp(first.id);

    const remaining = readGuestRecoveryOps();
    expect(remaining.map((op) => op.id)).toEqual([second.id]);
    expect(remaining[0]?.patches.y?.notes).toBe("tab-b");
  });

  it("replays only changed fields and keeps unrelated IndexedDB values", () => {
    const recovered = applyGuestRecoveryOps({ x: entry({ completed: true, notes: "idb notes" }) }, [
      {
        id: "patch-x",
        replace: false,
        upserts: {},
        patches: { x: { notes: "edited notes" } },
        deletes: [],
        createdAt: 1,
        seq: 1,
        order: 1,
        epoch: 0,
      },
    ]);

    expect(recovered.x.completed).toBe(true);
    expect(recovered.x.notes).toBe("edited notes");
  });

  it("retires a superseded failed op after a newer write commits", async () => {
    fake.seed({ x: entry({ notes: "original" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "original" } }));
    const store = await openTab();
    await settle(store);

    fake.control.failWrites = true;
    store.progressRepo.setNotes("x", "older failed");
    await settle(store);
    expect(guestRecoveryPending()).toBe(true);

    fake.control.failWrites = false;
    store.progressRepo.setNotes("x", "newer committed");
    await settle(store);

    const reloaded = await openTab();
    await settle(reloaded);
    expect(reloaded.getEntry("x").notes).toBe("newer committed");
    expect(fake.dump().progress.x.notes).toBe("newer committed");
  });

  it("does not replace IndexedDB when the migration marker appears inside the write", async () => {
    fake.seed({ x: entry({ notes: "authoritative" }) });
    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    const wrote = await writeGuestIndexedDb(db, {
      base: {},
      next: { x: entry({ notes: "legacy snapshot" }) },
      replace: true,
      onlyIfUnmarked: true,
    });

    expect(wrote).toBe(false);
    expect(fake.dump().progress.x.notes).toBe("authoritative");
  });

  it("does not restore an unchanged record that another tab removed", async () => {
    fake.seed({ y: entry({ notes: "kept y" }) });
    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    await writeGuestIndexedDb(db, {
      base: {
        x: entry({ notes: "stale x" }),
        y: entry({ notes: "old y" }),
      },
      next: {
        x: entry({ notes: "stale x" }),
        y: entry({ notes: "edited y" }),
      },
    });

    const stored = await readGuestIndexedDb(db);
    expect(stored.progress.x).toBeUndefined();
    expect(stored.progress.y.notes).toBe("edited y");
  });

  it("handles a read-request failure without an unhandled rejection", async () => {
    fake.seed({ x: entry({ notes: "x" }) });
    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    fake.control.failReads = true;

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      await expect(readGuestIndexedDb(db)).rejects.toThrow();
      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("keeps a failed reset and a later edit together until the replacement write succeeds", async () => {
    fake.seed({ x: entry({ notes: "keep until reset" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "keep until reset" } }));
    const store = await openTab();
    await settle(store);

    fake.control.failWrites = true;
    store.progressRepo.resetAll();
    await settle(store);
    expect(store.getAllProgress()).toEqual({});

    fake.control.failWrites = false;
    store.progressRepo.setNotes("y", "after reset");
    await settle(store);

    expect(store.getEntry("x").notes).toBe("");
    expect(store.getAllProgress().x).toBeUndefined();
    expect(store.getEntry("y").notes).toBe("after reset");
    expect(fake.dump().progress.x).toBeUndefined();
    expect(fake.dump().progress.y.notes).toBe("after reset");

    const reloaded = await openTab();
    await settle(reloaded);
    expect(Object.keys(reloaded.getAllProgress())).toEqual(["y"]);
  });

  it("retries late recovery against the durable IndexedDB snapshot", async () => {
    fake.seed({ x: entry({ notes: "durable" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "durable" } }));
    localStorage.setItem(
      "dsa-studio:guest-progress-idb-recovery:guest-op-late",
      JSON.stringify({
        id: "guest-op-late",
        replace: false,
        upserts: {},
        patches: { x: { notes: "recovered edit" } },
        deletes: [],
        createdAt: 1,
        seq: 1,
        order: 1,
        epoch: 0,
      }),
    );
    localStorage.setItem(GUEST_IDB_STALE_KEY, "1");

    fake.control.failWritesRemaining = 1;
    const store = await openTab();
    await settle(store);

    expect(store.getEntry("x").notes).toBe("recovered edit");
    expect(fake.dump().progress.x.notes).toBe("recovered edit");
    expect(guestRecoveryPending()).toBe(false);
  });

  it("does not retire a newer in-memory recovery op when an older write commits", async () => {
    fake.seed({ x: entry({ notes: "original" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "original" } }));
    const store = await openTab();
    await settle(store);

    fake.control.holdWrites = true;
    store.progressRepo.setNotes("x", "older pending");
    await new Promise((r) => setTimeout(r, 80));

    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key.startsWith("dsa-studio:guest-progress-idb-recovery:")) {
        throw new Error("QuotaExceededError");
      }
      return original.call(this, key, value);
    });

    store.progressRepo.setNotes("x", "newer memory");
    await new Promise((r) => setTimeout(r, 80));

    fake.control.failWrites = true;
    fake.control.releaseWrites();
    await settle(store);

    expect(fake.dump().progress.x?.notes).not.toBe("newer memory");
    const guest = await store.readGuestProgress();
    expect(guest.x.notes).toBe("newer memory");
  });

  it("orders recovery ops across tabs without using tab-local seq", async () => {
    const earlier = {
      id: "guest-op-tab-a",
      replace: false,
      upserts: {},
      patches: { x: { notes: "earlier failed" } },
      deletes: [],
      createdAt: 50,
      seq: 20,
      order: 1,
      epoch: 0,
    };
    const later = {
      id: "guest-op-tab-b",
      replace: false,
      upserts: {},
      patches: { x: { notes: "later stored" } },
      deletes: [],
      createdAt: 50,
      seq: 1,
      order: 2,
      epoch: 0,
    };

    expect(compareGuestRecoveryOps(earlier, later)).toBeLessThan(0);
    const replayed = applyGuestRecoveryOps(
      { x: entry({ notes: "later stored" }) },
      [later, earlier].sort(compareGuestRecoveryOps),
    );
    expect(replayed.x.notes).toBe("later stored");

    localStorage.setItem(
      "dsa-studio:guest-progress-idb-recovery:guest-op-tab-a",
      JSON.stringify(earlier),
    );
    localStorage.setItem(
      "dsa-studio:guest-progress-idb-recovery:guest-op-tab-b",
      JSON.stringify(later),
    );
    retireSupersededRecoveryOps(later);
    expect(readGuestRecoveryOps().map((op) => op.id)).toEqual(["guest-op-tab-b"]);

    fake.seed({ x: entry({ notes: "later stored" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "later stored" } }));
    const store = await openTab();
    await settle(store);
    const guest = await store.readGuestProgress();
    expect(guest.x.notes).toBe("later stored");
  });

  it("fences a queued write whose epoch predates a completed reset", async () => {
    fake.seed({ x: entry({ notes: "before reset" }) });
    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    await writeGuestIndexedDb(db, {
      base: { x: entry({ notes: "before reset" }) },
      next: {},
      replace: true,
      epoch: 0,
    });
    expect(fake.dump().progress.x).toBeUndefined();

    const wrote = await writeGuestIndexedDb(db, {
      base: {},
      next: { x: entry({ notes: "stale queued edit" }) },
      epoch: 0,
    });
    expect(wrote).toBe(true);
    expect(fake.dump().progress.x).toBeUndefined();
  });

  it("builds an outstanding replacement from the durable snapshot", async () => {
    fake.seed({
      x: entry({ notes: "reset me" }),
      z: entry({ notes: "other tab z" }),
    });
    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    await writeGuestIndexedDb(db, {
      base: { x: entry({ notes: "reset me" }) },
      next: { y: entry({ notes: "tab local y" }) },
      replace: true,
      epoch: 0,
      recoveryOps: [
        {
          id: "reset-op",
          replace: true,
          upserts: {},
          patches: {},
          deletes: ["x"],
          createdAt: 1,
          seq: 1,
          order: 1,
          epoch: 0,
        },
        {
          id: "add-y",
          replace: false,
          upserts: {},
          patches: { y: { notes: "tab local y" } },
          deletes: [],
          createdAt: 2,
          seq: 2,
          order: 2,
          epoch: 0,
        },
      ],
    });

    const stored = await readGuestIndexedDb(db);
    expect(stored.progress.x).toBeUndefined();
    expect(stored.progress.y.notes).toBe("tab local y");
    expect(stored.progress.z.notes).toBe("other tab z");
  });

  it("replays memory-only recovery ops in commit order with the journal", () => {
    const olderMemory = {
      id: "memory-old",
      replace: false,
      upserts: {},
      patches: { x: { notes: "older memory" } },
      deletes: [],
      createdAt: 1,
      seq: 1,
      order: 1,
      epoch: 0,
    };
    const newerJournal = {
      id: "journal-new",
      replace: false,
      upserts: {},
      patches: { x: { notes: "newer journal" } },
      deletes: [],
      createdAt: 2,
      seq: 2,
      order: 2,
      epoch: 0,
    };
    const replayed = applyGuestRecoveryOps(
      { x: entry({ notes: "base" }) },
      [newerJournal, olderMemory].sort(compareGuestRecoveryOps),
    );
    expect(replayed.x.notes).toBe("newer journal");
  });

  it("does not restore a discarded whiteboard after a reported save failure", async () => {
    const store = await openTab();
    await settle(store);
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === LEGACY_KEY) throw new Error("QuotaExceededError");
      return original.call(this, key, value);
    });
    fake.control.failWrites = true;

    expect(await store.progressRepo.setWhiteboard("x", "discard-me")).toBe(false);
    expect(guestRecoveryPending()).toBe(false);

    fake.control.failWrites = false;
    const reloaded = await openTab();
    await settle(reloaded);
    expect(reloaded.getEntry("x").whiteboard).toBe("");
  });

  it("serializes recovery order allocation across callers", async () => {
    const first = await allocateGuestRecoveryOrder();
    const second = await allocateGuestRecoveryOrder();
    expect(second).toBe(first + 1);
  });

  it("allocates unique causal orders for concurrent two-tab ops in the same millisecond", async () => {
    const tabA = await import("../src/lib/progress/guest-progress-indexeddb.ts?order-tab=a");
    const tabB = await import("../src/lib/progress/guest-progress-indexeddb.ts?order-tab=b");
    const now = 1_767_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(now);

    const [opA, opB] = await Promise.all([
      tabA.makeGuestRecoveryOpLocked({}, { x: entry({ notes: "tab-a" }) }, false),
      tabB.makeGuestRecoveryOpLocked({}, { x: entry({ notes: "tab-b" }) }, false),
    ]);

    expect(opA.createdAt).toBe(now);
    expect(opB.createdAt).toBe(now);
    expect(opA.order).toBeGreaterThan(0);
    expect(opB.order).toBeGreaterThan(0);
    expect(opA.order).not.toBe(opB.order);

    tabA.appendGuestRecoveryOp(opA);
    tabB.appendGuestRecoveryOp(opB);
    const ordered = tabA.readGuestRecoveryOps();
    expect(ordered.map((op) => op.order)).toEqual(
      [...ordered.map((op) => op.order)].sort((a, b) => a - b),
    );

    const replayed = tabA.applyGuestRecoveryOps({ x: entry({ notes: "base" }) }, ordered);
    const later = opA.order > opB.order ? opA : opB;
    expect(replayed.x.notes).toBe(later.patches.x?.notes);
  });

  it("assigns a stable causal order before an operation is replayable", () => {
    const older = makeGuestRecoveryOp(
      { x: entry({ notes: "base" }) },
      { x: entry({ notes: "older" }) },
      false,
    );
    const newer = makeGuestRecoveryOp(
      { x: entry({ notes: "older" }) },
      { x: entry({ notes: "newer" }) },
      false,
    );
    expect(older.order).toBeGreaterThan(0);
    expect(newer.order).toBeGreaterThan(older.order);
    appendGuestRecoveryOp(older);
    appendGuestRecoveryOp(newer);
    const replayed = applyGuestRecoveryOps({ x: entry({ notes: "base" }) }, readGuestRecoveryOps());
    expect(replayed.x.notes).toBe("newer");
  });

  it("preserves the legacy snapshot on first migration even when recovery ops exist", async () => {
    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    await writeGuestIndexedDb(db, {
      base: {},
      next: {
        x: entry({ completed: true }),
        y: entry({ notes: "early y" }),
      },
      replace: true,
      onlyIfUnmarked: true,
      recoveryOps: [
        {
          id: "early-y",
          replace: false,
          upserts: {},
          patches: { y: { notes: "early y" } },
          deletes: [],
          createdAt: 1,
          seq: 1,
          order: 1,
          epoch: 0,
        },
      ],
    });

    const stored = await readGuestIndexedDb(db);
    expect(stored.progress.x.completed).toBe(true);
    expect(stored.progress.y.notes).toBe("early y");
  });

  it("keeps an edit made after reset is queued but before the reset settles", async () => {
    fake.seed({ x: entry({ notes: "before reset" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "before reset" } }));
    const store = await openTab();
    await settle(store);

    fake.control.holdWrites = true;
    store.progressRepo.resetAll();
    await new Promise((r) => setTimeout(r, 80));
    store.progressRepo.setNotes("y", "after queued reset");
    await new Promise((r) => setTimeout(r, 80));
    fake.control.releaseWrites();
    await settle(store);

    expect(store.getAllProgress().x).toBeUndefined();
    expect(store.getEntry("y").notes).toBe("after queued reset");
    expect(fake.dump().progress.y.notes).toBe("after queued reset");
  });

  it("refreshes the guest epoch from the same marker before notifying consumers", async () => {
    fake.seed({ x: entry({ notes: "epoch-one" }) });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ x: { notes: "epoch-one" } }));
    const store = await openTab();
    await settle(store);

    const db = await openGuestProgressDb(fake.factory as unknown as IDBFactory);
    await writeGuestIndexedDb(db, {
      base: { x: entry({ notes: "epoch-one" }) },
      next: {},
      replace: true,
    });

    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("dsa-studio-guest-progress");
      channel.postMessage("changed");
      channel.close();
    }
    await settle(store);

    store.progressRepo.setNotes("y", "after remote reset");
    await settle(store);
    expect(fake.dump().progress.y.notes).toBe("after remote reset");
    expect(fake.dump().progress.x).toBeUndefined();
  });

  it("handles a rejected retirement cleanup without dropping outstanding recovery", async () => {
    const store = await openTab();
    await settle(store);
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      fake.control.failWrites = true;
      store.progressRepo.setNotes("x", "still recoverable");
      await settle(store);
      fake.control.failWrites = false;
      store.progressRepo.setNotes("x", "committed later");
      await settle(store);
      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).toEqual([]);
      expect(store.getEntry("x").notes).toBe("committed later");
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("cancels the whiteboard recovery op captured before the persistence await", async () => {
    const store = await openTab();
    await settle(store);
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === LEGACY_KEY) throw new Error("QuotaExceededError");
      return original.call(this, key, value);
    });
    fake.control.failWrites = true;

    const whiteboardSave = store.progressRepo.setWhiteboard("board", "discard-me");
    store.progressRepo.setNotes("note", "keep this note");
    expect(await whiteboardSave).toBe(false);

    const remaining = readGuestRecoveryOps();
    expect(remaining.some((op) => op.patches.board?.whiteboard === "discard-me")).toBe(false);
    expect(
      remaining.some((op) => op.patches.note?.notes === "keep this note") ||
        store.getEntry("note").notes === "keep this note",
    ).toBe(true);
  });
});

describe("database name", () => {
  it("uses a database separate from the personal Notes Library", () => {
    expect(GUEST_PROGRESS_DB_NAME).toBe("dsa-studio-guest-progress");
    expect(GUEST_PROGRESS_DB_NAME).not.toBe("dsa-studio-personal-notes");
  });
});
