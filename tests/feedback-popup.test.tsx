import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FeedbackPopup } from "@/components/FeedbackPopup";
import {
  canShowFeedbackPrompt,
  checkFeedbackRateLimit,
  FEEDBACK_DISMISSED_KEY,
  FEEDBACK_RATE_LIMIT_MAX,
  feedbackSubmissionSchema,
  resetFeedbackRateLimitForTests,
} from "@/lib/feedback";

beforeEach(() => {
  window.localStorage.clear();
  resetFeedbackRateLimitForTests();
});

afterEach(() => {
  cleanup();
});

describe("feedback policy & validation (Issue #154)", () => {
  it("suppresses prompt during active study sessions or after dismissal", () => {
    expect(
      canShowFeedbackPrompt({ dismissed: false, isStudyActive: true, meaningfulActionsCount: 5 }),
    ).toBe(false);
    expect(
      canShowFeedbackPrompt({ dismissed: true, isStudyActive: false, meaningfulActionsCount: 5 }),
    ).toBe(false);
    expect(
      canShowFeedbackPrompt({ dismissed: false, isStudyActive: false, meaningfulActionsCount: 2 }),
    ).toBe(false);
    expect(
      canShowFeedbackPrompt({ dismissed: false, isStudyActive: false, meaningfulActionsCount: 3 }),
    ).toBe(true);
  });

  it("validates category, message length, and optional email", () => {
    const valid = feedbackSubmissionSchema.safeParse({
      category: "bug",
      message: "The chart tooltip overlaps on mobile.",
      replyEmail: "user@example.com",
      includeDiagnostics: true,
    });
    expect(valid.success).toBe(true);

    const tooShort = feedbackSubmissionSchema.safeParse({
      category: "idea",
      message: "short",
    });
    expect(tooShort.success).toBe(false);
  });

  it("rate-limits repeated submissions per client key", () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < FEEDBACK_RATE_LIMIT_MAX; i++) {
      expect(checkFeedbackRateLimit("client-1", now + i * 1000).allowed).toBe(true);
    }
    const blocked = checkFeedbackRateLimit("client-1", now + 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });
});

describe("FeedbackPopup component", () => {
  it("remembers dismissal in localStorage", () => {
    render(<FeedbackPopup isStudyActive={false} meaningfulActionsCount={4} />);
    const dismissBtn = screen.getByRole("button", { name: /Dismiss feedback prompt/i });
    fireEvent.click(dismissBtn);
    expect(window.localStorage.getItem(FEEDBACK_DISMISSED_KEY)).toBe("true");
    expect(screen.queryByRole("region", { name: /Feedback invitation/i })).toBeNull();
  });

  it("supports submission and retry on failure", async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error("Server busy"))
      .mockResolvedValueOnce(undefined);

    render(<FeedbackPopup onSubmitFeedback={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: /Send feedback/i }));

    fireEvent.change(screen.getByLabelText(/Message/i), {
      target: { value: "Keyboard focus ring is super helpful!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send feedback/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Server busy");
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText(/Thanks for your feedback/i)).toBeTruthy();
    });
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
});
