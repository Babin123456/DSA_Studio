import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, Compass, ExternalLink, RefreshCw, WifiOff } from "lucide-react";
import { isTransientConnectionError, resolveRecoveryContext } from "@/lib/recovery";

export interface MissingPageRecoveryProps {
  mode?: "not-found" | "error";
  pathname?: string;
  error?: unknown;
  onRetry?: () => void;
  titleOverride?: string;
  descriptionOverride?: string;
}

export function MissingPageRecovery({
  mode = "not-found",
  pathname,
  error,
  onRetry,
  titleOverride,
  descriptionOverride,
}: MissingPageRecoveryProps) {
  const currentPath =
    pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const context = resolveRecoveryContext(currentPath);
  const transient = mode === "error" && isTransientConnectionError(error);

  const badge =
    mode === "error"
      ? transient
        ? "Temporary connection issue"
        : "Something went wrong"
      : context.badge;

  const title =
    titleOverride ??
    (mode === "error"
      ? transient
        ? "We couldn't reach the server right now"
        : "This page didn't load"
      : context.title);

  const description =
    descriptionOverride ??
    (mode === "error"
      ? transient
        ? "Your connection or our backend may be temporarily unavailable. Your local progress is safe—try again in a moment."
        : "An unexpected error interrupted loading this view. You can retry or return to a safe page below."
      : context.description);

  const Icon = mode === "error" ? (transient ? WifiOff : AlertTriangle) : Compass;

  return (
    <main
      aria-labelledby="recovery-heading"
      className="flex min-h-[70vh] w-full items-center justify-center bg-background px-4 py-10 sm:px-6"
    >
      <section className="w-full max-w-xl rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-foreground">
            <Icon className="size-5" aria-hidden="true" />
          </div>
          <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground">
            {badge}
          </span>
        </div>

        <h1
          id="recovery-heading"
          className="mt-5 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
        >
          {title}
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{description}</p>

        {mode === "error" && onRetry && (
          <div className="mt-5">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}

        <nav aria-label="Recovery navigation" className="mt-6 space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {context.links.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={
                  item.primary
                    ? "flex flex-col justify-between rounded-xl bg-primary px-4 py-3 text-left text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    : "flex flex-col justify-between rounded-xl border border-border bg-background px-4 py-3 text-left text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                }
              >
                <span className="text-sm font-medium">{item.label}</span>
                <span
                  className={
                    item.primary
                      ? "mt-0.5 text-xs text-primary-foreground/80"
                      : "mt-0.5 text-xs text-muted-foreground"
                  }
                >
                  {item.description}
                </span>
              </Link>
            ))}
          </div>
        </nav>

        <div className="mt-6 flex flex-col gap-3 border-t border-border pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.assign(context.links[0]?.to ?? "/");
                }
              }
            }}
            className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Go back
          </button>

          <a
            href={context.helpHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {context.helpLabel}
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>
    </main>
  );
}
