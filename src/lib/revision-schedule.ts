import { z } from "zod";

export const ratings = ["Again", "Hard", "Good", "Easy"] as const;
export type Rating = (typeof ratings)[number];
const initialEase = 2.5;
const maxDays = 3650;

export const scheduleFields = {
  nextReviewAt: z.iso.date().nullable().optional(),
  interval: z.number().int().min(1).max(maxDays).optional(),
  easeFactor: z.number().min(1.3).max(3).optional(),
};

export interface ReviewSchedule {
  nextReviewAt?: string | null;
  interval?: number;
  easeFactor?: number;
}

type Revision = ReviewSchedule & { needsRevision: boolean };

// Store calendar days so a review stays due on the same date across time zones.
export function reviewDay(now = new Date(), days = 0): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function isDue(entry: Revision | undefined, today: string): boolean {
  return Boolean(entry?.needsRevision && (!entry.nextReviewAt || entry.nextReviewAt <= today));
}

export function setRevision(enabled: boolean, now = new Date()) {
  return {
    needsRevision: enabled,
    nextReviewAt: enabled ? reviewDay(now, 1) : null,
    interval: 1,
    easeFactor: initialEase,
  };
}

// Four-grade SM-2 variant. A lapse restarts the interval, retaining learned ease.
export function rateRevision(entry: ReviewSchedule, rating: Rating, now = new Date()) {
  const previous = entry.interval ?? 1;
  const ease = entry.easeFactor ?? initialEase;
  const adjustment = { Again: -0.2, Hard: -0.15, Good: 0, Easy: 0.15 }[rating];
  const easeFactor = Math.min(3, Math.max(1.3, Math.round((ease + adjustment) * 100) / 100));
  const hard = Math.max(previous + 1, Math.round(previous * 1.2));
  const good = Math.max(hard + 1, Math.round(previous * ease));
  const easy = Math.max(good + 1, Math.round(good * 1.3));
  const interval = Math.min(maxDays, { Again: 1, Hard: hard, Good: good, Easy: easy }[rating]);
  return {
    needsRevision: true,
    lastRevisedAt: now.toISOString(),
    nextReviewAt: reviewDay(now, interval),
    interval,
    easeFactor,
  };
}
