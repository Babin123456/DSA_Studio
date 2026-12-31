import { useRouter } from "@tanstack/react-router";
import { useContext, useEffect, useRef, useState } from "react";
import { ShellContext } from "@/lib/shell-context";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import { DISCORD_URL, ISSUES_URL } from "@/lib/support-links";

export type CrashReason = "first" | "repeated" | "outdated";

const MESSAGES: Record<CrashReason, string> = {
  first: "Something went wrong while showing it. Try again, go back home, or get help.",
  repeated: "It failed again. Reload the page, or get help if it keeps happening.",
  outdated: "The app may have been updated since you opened it. Reload to get the latest version.",
};

// A crash this soon after "Try again" counts as the same problem coming back.
const RETRY_WINDOW_MS = 30_000;
const lastRetry = new WeakMap<object, { href: string; until: number }>();

const primaryClass =
  "inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-60";
const secondaryClass =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const supportClass = "font-medium text-foreground underline underline-offset-4";

function isOutdatedBuild(error: unknown) {
  const message = error instanceof Error ? `${error.name} ${error.message}` : "";
  return /dynamically imported module|importing a module script failed|unable to preload css|ChunkLoadError/i.test(
    message,
  );
}

/**
 * Shown when a route or the app around it throws. It works without any app
 * provider or shell, and it never prints the error, which can hold private data.
 */
export function CrashScreen({
  reason,
  retrying = false,
  onRetry,
  onReload,
}: {
  reason: CrashReason;
  retrying?: boolean;
  onRetry: () => void;
  onReload: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The shell already provides the main landmark and takes up part of the screen.
  const inShell = useContext(ShellContext) !== null;
  const Wrapper = inShell ? "div" : "main";

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <Wrapper
      className={`flex items-center justify-center px-4 py-10 ${
        inShell ? "min-h-[60vh]" : "min-h-screen bg-background"
      }`}
    >
      <div className="w-full max-w-md text-center">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight text-foreground outline-none"
        >
          This page didn't load
        </h1>
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {MESSAGES[reason]}
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reason === "first" ? onRetry : onReload}
            disabled={reason === "first" && retrying}
            className={primaryClass}
          >
            {reason === "first" ? "Try again" : "Reload page"}
          </button>
          {/* Full page loads on purpose: they start the app again from scratch. */}
          <a href="/" className={secondaryClass}>
            Go home
          </a>
          <a href="/help" className={secondaryClass}>
            Get help
          </a>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">
          If Help does not open,{" "}
          <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className={supportClass}>
            report it on GitHub
          </a>{" "}
          or{" "}
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={supportClass}>
            ask on Discord
          </a>
          . Do not share passwords or private notes.
        </p>
      </div>
    </Wrapper>
  );
}

export function RootErrorScreen({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  const href = router.state.location.href;
  const [repeated, setRepeated] = useState(() => {
    const retry = lastRetry.get(router);
    return retry?.href === href && Date.now() < retry.until;
  });

  const [retrying, setRetrying] = useState(false);

  // Logged while rendering, because effects never run during server rendering.
  console.error(error);

  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  async function retry() {
    setRetrying(true);
    // The window starts when the retry ends, however long that takes.
    const attempt = { href, until: Infinity };
    lastRetry.set(router, attempt);
    try {
      await router.invalidate();
    } catch (failure) {
      console.error(failure);
    }
    attempt.until = Date.now() + RETRY_WINDOW_MS;
    reset();
    // Only matters if this screen is still here, which means the retry failed.
    setRepeated(true);
  }

  return (
    <CrashScreen
      reason={isOutdatedBuild(error) ? "outdated" : repeated ? "repeated" : "first"}
      retrying={retrying}
      onRetry={() => void retry()}
      onReload={() => window.location.reload()}
    />
  );
}
