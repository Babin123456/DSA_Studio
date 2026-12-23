import { scheduleFields } from "../revision-schedule";
import { z } from "zod";

import type { ProgressMap } from "../progress-store";

const CACHE_PREFIX = "dsa-studio:progress-cache:v1:";

const entrySchema = z.strictObject({
  ...scheduleFields,
  completed: z.boolean(),
  bookmarked: z.boolean(),
  needsRevision: z.boolean(),
  notes: z.string(),
  whiteboard: z.string().max(250_000).default(""),
  completedAt: z.iso.datetime({ offset: true }).nullable(),
  lastRevisedAt: z.iso.datetime({ offset: true }).nullable(),
});

const cacheSchema = z.strictObject({
  version: z.literal(1),
  userId: z.uuid(),
  savedAt: z.iso.datetime(),

  records: z.array(
    z.strictObject({
      problemId: z.string().min(1),
      entry: entrySchema,
    }),
  ),
});

type CacheStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function getCacheKey(userId: string): string {
  return `${CACHE_PREFIX}${z.uuid().parse(userId)}`;
}

export function createProgressCache(userId: string, storage: CacheStorage) {
  const key = getCacheKey(userId);

  function read(): {
    progress: ProgressMap;
    savedAt: string;
  } | null {
    const raw = storage.getItem(key);

    if (raw === null) {
      return null;
    }

    const cached = cacheSchema.parse(JSON.parse(raw));

    if (cached.userId !== userId) {
      throw new Error("Progress cache account mismatch.");
    }

    const progress = Object.create(null) as ProgressMap;

    for (const record of cached.records) {
      progress[record.problemId] = {
        ...record.entry,
      };
    }

    return {
      progress,
      savedAt: cached.savedAt,
    };
  }

  function write(progress: ProgressMap): void {
    const cached = cacheSchema.parse({
      version: 1,
      userId,
      savedAt: new Date().toISOString(),

      records: Object.entries(progress).map(([problemId, entry]) => ({
        problemId,
        entry,
      })),
    });

    storage.setItem(key, JSON.stringify(cached));
  }

  function clear(): void {
    storage.removeItem(key);
  }

  return {
    read,
    write,
    clear,
  };
}

export type ProgressCache = ReturnType<typeof createProgressCache>;
