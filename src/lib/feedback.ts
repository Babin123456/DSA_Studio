import { z } from "zod";

export const FEEDBACK_DISMISSED_KEY = "dsa-studio-feedback-dismissed-v1";
export const FEEDBACK_MEANINGFUL_THRESHOLD = 3;
export const FEEDBACK_RATE_LIMIT_MAX = 5;
export const FEEDBACK_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

export const feedbackCategorySchema = z.enum(["bug", "idea", "other"]);
export type FeedbackCategory = z.infer<typeof feedbackCategorySchema>;

export const feedbackSubmissionSchema = z.object({
  category: feedbackCategorySchema,
  message: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters so we can act on your feedback.")
    .max(2000, "Feedback message must be 2000 characters or fewer."),
  replyEmail: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .optional()
    .or(z.literal("")),
  includeDiagnostics: z.boolean().default(false),
  diagnostics: z
    .object({
      pathname: z.string().max(200).optional(),
      viewport: z.string().max(40).optional(),
      theme: z.string().max(40).optional(),
    })
    .optional(),
});

export type FeedbackSubmissionInput = z.infer<typeof feedbackSubmissionSchema>;

export interface FeedbackPromptPolicyInput {
  dismissed: boolean;
  isStudyActive: boolean;
  meaningfulActionsCount: number;
}

/**
 * Determines whether the opt-in feedback prompt may be shown without interrupting
 * active study sessions or re-prompting users who dismissed it.
 */
export function canShowFeedbackPrompt(input: FeedbackPromptPolicyInput): boolean {
  if (input.dismissed) return false;
  if (input.isStudyActive) return false;
  return input.meaningfulActionsCount >= FEEDBACK_MEANINGFUL_THRESHOLD;
}

export function isFeedbackPromptDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(FEEDBACK_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function persistFeedbackDismissal(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FEEDBACK_DISMISSED_KEY, "true");
  } catch {
    // Ignore storage errors in restricted environments
  }
}

const MAX_RATE_LIMIT_KEYS = 5_000;
const rateLimitStore = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

function pruneExpiredRateLimits(windowStart: number): void {
  for (const [key, timestamps] of rateLimitStore.entries()) {
    const active = timestamps.filter((ts) => ts > windowStart);
    if (active.length === 0) rateLimitStore.delete(key);
    else rateLimitStore.set(key, active);
  }
}

/**
 * Bounded sliding-window rate limiter for feedback submissions.
 * Note: this in-memory map is single-process only; multi-worker deployments
 * should enforce the same window in a shared expiring store (e.g. Postgres/KV).
 */
export function checkFeedbackRateLimit(
  clientKey: string,
  nowMs: number = Date.now(),
): RateLimitResult {
  const windowStart = nowMs - FEEDBACK_RATE_LIMIT_WINDOW_MS;
  if (rateLimitStore.size >= MAX_RATE_LIMIT_KEYS) {
    pruneExpiredRateLimits(windowStart);
    if (rateLimitStore.size >= MAX_RATE_LIMIT_KEYS) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey !== undefined) rateLimitStore.delete(oldestKey);
    }
  }
  const recent = (rateLimitStore.get(clientKey) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= FEEDBACK_RATE_LIMIT_MAX) {
    const oldest = recent[0] ?? nowMs;
    rateLimitStore.set(clientKey, recent);
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, oldest + FEEDBACK_RATE_LIMIT_WINDOW_MS - nowMs),
    };
  }

  recent.push(nowMs);
  rateLimitStore.set(clientKey, recent);
  return {
    allowed: true,
    remaining: FEEDBACK_RATE_LIMIT_MAX - recent.length,
    retryAfterMs: 0,
  };
}

export function resetFeedbackRateLimitForTests(): void {
  rateLimitStore.clear();
}
