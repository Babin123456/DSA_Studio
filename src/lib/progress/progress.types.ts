import type { ReviewSchedule } from "../revision-schedule";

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

export type ProgressPatch = Partial<ProgressEntry>;

export interface ProgressRow {
  problem_id: string;
  completed: boolean;
  bookmarked: boolean;
  needs_revision: boolean;
  notes: string;
  whiteboard: string;
  completed_at: string | null;
  last_revised_at: string | null;
  next_review_at?: string | null;
  review_interval?: number;
  ease_factor?: number;
}

export interface ProgressRecord {
  problemId: string;
  entry: ProgressEntry;
}

export type DatabaseProgressPatch = Partial<Omit<ProgressRow, "problem_id">>;

export const PROGRESS_COLUMNS =
  "problem_id,completed,bookmarked,needs_revision,notes,whiteboard,completed_at,last_revised_at,next_review_at,review_interval,ease_factor";

export function toProgressRecord(row: ProgressRow): ProgressRecord {
  return {
    problemId: row.problem_id,
    entry: {
      completed: row.completed,
      bookmarked: row.bookmarked,
      needsRevision: row.needs_revision,
      notes: row.notes,
      whiteboard: row.whiteboard ?? "",
      completedAt: row.completed_at,
      lastRevisedAt: row.last_revised_at,
      nextReviewAt: row.next_review_at,
      interval: row.review_interval,
      easeFactor: row.ease_factor,
    },
  };
}

export function toDatabasePatch(patch: ProgressPatch): DatabaseProgressPatch {
  const result: DatabaseProgressPatch = {};

  if (patch.completed !== undefined) {
    result.completed = patch.completed;
  }

  if (patch.bookmarked !== undefined) {
    result.bookmarked = patch.bookmarked;
  }

  if (patch.needsRevision !== undefined) {
    result.needs_revision = patch.needsRevision;
  }

  if (patch.notes !== undefined) {
    result.notes = patch.notes;
  }

  if (patch.whiteboard !== undefined) {
    result.whiteboard = patch.whiteboard;
  }

  if (patch.completedAt !== undefined) {
    result.completed_at = patch.completedAt;
  }

  if (patch.lastRevisedAt !== undefined) {
    result.last_revised_at = patch.lastRevisedAt;
  }

  if (patch.nextReviewAt !== undefined) result.next_review_at = patch.nextReviewAt;
  if (patch.interval !== undefined) result.review_interval = patch.interval;
  if (patch.easeFactor !== undefined) result.ease_factor = patch.easeFactor;

  return result;
}

export function assertExpectedUser(verifiedUserId: string, expectedUserId: string): void {
  if (verifiedUserId !== expectedUserId) {
    throw new Error("Your authentication session has changed.");
  }
}
