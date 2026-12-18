import { useState, type FormEvent } from "react";
import { MessageSquarePlus, Send, X } from "lucide-react";
import {
  canShowFeedbackPrompt,
  feedbackSubmissionSchema,
  isFeedbackPromptDismissed,
  persistFeedbackDismissal,
  type FeedbackCategory,
  type FeedbackSubmissionInput,
} from "@/lib/feedback";

export interface FeedbackPopupProps {
  isStudyActive?: boolean;
  meaningfulActionsCount?: number;
  onSubmitFeedback?: (payload: FeedbackSubmissionInput) => Promise<void>;
}

export function FeedbackPopup({
  isStudyActive = false,
  meaningfulActionsCount = 0,
  onSubmitFeedback,
}: FeedbackPopupProps) {
  const [dismissed, setDismissed] = useState(() => isFeedbackPromptDismissed());
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [message, setMessage] = useState("");
  const [replyEmail, setReplyEmail] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [errorText, setErrorText] = useState<string | null>(null);

  const showPromptBanner =
    !open &&
    canShowFeedbackPrompt({
      dismissed,
      isStudyActive,
      meaningfulActionsCount,
    });

  const handleDismiss = () => {
    persistFeedbackDismissal();
    setDismissed(true);
    setOpen(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    const parsed = feedbackSubmissionSchema.safeParse({
      category,
      message,
      replyEmail,
      includeDiagnostics,
      diagnostics: includeDiagnostics
        ? {
            pathname: typeof window !== "undefined" ? window.location.pathname : "/",
            viewport:
              typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : "",
          }
        : undefined,
    });

    if (!parsed.success) {
      setErrorText(parsed.error.issues[0]?.message ?? "Please check your feedback details.");
      return;
    }

    if (!onSubmitFeedback) {
      setStatus("error");
      setErrorText("Feedback submission is currently unavailable. Your draft has been preserved.");
      return;
    }

    setStatus("submitting");
    try {
      await onSubmitFeedback(parsed.data);
      setStatus("success");
      setMessage("");
    } catch (err) {
      setStatus("error");
      setErrorText(
        err instanceof Error ? err.message : "Could not send feedback. Please try again.",
      );
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {showPromptBanner && (
        <div
          role="region"
          aria-label="Feedback invitation"
          className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground shadow-md"
        >
          <span>Have a quick thought on DSA Studio?</span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-md bg-primary px-2 py-1 font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Share
          </button>
          <button
            type="button"
            aria-label="Dismiss feedback prompt"
            onClick={handleDismiss}
            className="rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {open ? (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="feedback-dialog-title"
          className="w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-border bg-card p-4 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="feedback-dialog-title" className="text-sm font-semibold text-foreground">
              Send feedback
            </h2>
            <button
              type="button"
              aria-label="Close feedback dialog"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {status === "success" ? (
            <div className="mt-3 space-y-3 text-sm">
              <p className="text-foreground">Thanks for your feedback! We read every note.</p>
              <button
                type="button"
                onClick={() => {
                  setStatus("idle");
                  setOpen(false);
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-3 space-y-3">
              <div>
                <label htmlFor="feedback-category" className="block text-xs font-medium">
                  Category
                </label>
                <select
                  id="feedback-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                  className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="bug">Bug report</option>
                  <option value="idea">Feature idea</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label htmlFor="feedback-message" className="block text-xs font-medium">
                  Message
                </label>
                <textarea
                  id="feedback-message"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us what happened or what would help..."
                  className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div>
                <label htmlFor="feedback-email" className="block text-xs font-medium">
                  Reply email (optional)
                </label>
                <input
                  id="feedback-email"
                  type="email"
                  value={replyEmail}
                  onChange={(e) => setReplyEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={includeDiagnostics}
                  onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                  className="rounded border-border"
                />
                Include basic page &amp; viewport diagnostics (opt-in)
              </label>

              {errorText && (
                <p role="alert" className="text-xs text-destructive">
                  {errorText}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={status === "submitting"}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  {status === "submitting"
                    ? "Sending..."
                    : status === "error"
                      ? "Retry"
                      : "Send feedback"}
                </button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquarePlus className="size-3.5" aria-hidden="true" />
          Send feedback
        </button>
      )}
    </div>
  );
}
