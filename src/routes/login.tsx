import { createFileRoute, Link } from "@tanstack/react-router";

import { ShieldCheck, ArrowLeft } from "lucide-react";
import { StudioLogo } from "@/components/StudioLogo";

import { Button } from "@/components/ui/button";
import { OAuthSignInButtons } from "@/components/auth/OAuthSignInButtons";
import { getSafeRedirect } from "@/lib/auth/redirect";
import { useAuth } from "@/hooks/useAuth";

interface LoginSearch {
  next: string;
  error?: string;
}

const errorMessages: Record<string, string> = {
  oauth_cancelled: "Sign-in was cancelled. You can try again.",

  missing_code: "The authentication response was incomplete.",

  authentication_failed: "Authentication failed. Please try again.",

  invalid_session: "Unable to establish your session. Please sign in again.",

  auth_unavailable: "Authentication is currently unavailable.",

  profile_init_failed: "Unable to initialize your profile. Please try signing in again.",
};

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    next: getSafeRedirect(typeof search.next === "string" ? search.next : "/profile"),

    error: typeof search.error === "string" ? search.error : undefined,
  }),

  head: () => ({
    meta: [
      {
        title: "Sign in | DSA Studio",
      },
    ],
  }),

  component: LoginPage,
});

function LoginPage() {
  const { next, error } = Route.useSearch();
  const { isAuthenticated } = useAuth();

  const errorMessage = error
    ? Object.hasOwn(errorMessages, error)
      ? errorMessages[error]
      : "Something went wrong. Please try again."
    : null;

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-3 text-center">
          <StudioLogo className="mx-auto size-16 rounded-2xl border border-border bg-background object-contain" />

          <h1 className="text-2xl font-bold tracking-tight">Welcome to DSA Studio</h1>

          <p className="text-sm text-muted-foreground">
            Sign up or sign in to get a public profile URL. Your aggregate progress will be visible
            to anyone with the link; individual problems, notes, and bookmarks stay private. Add a
            coding profile card whenever you like.
          </p>
        </div>

        <div className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {errorMessage}
            </div>
          )}

          {isAuthenticated ? (
            <div className="space-y-3 text-center">
              <p className="text-sm">You are already signed in.</p>

              <Button asChild className="w-full">
                <a href={next}>Continue</a>
              </Button>
            </div>
          ) : (
            <OAuthSignInButtons next={next} />
          )}

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>

            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <Button asChild variant="outline" className="w-full">
            <Link to="/">Continue as Guest</Link>
          </Button>

          <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-3">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />

            <p className="text-xs text-muted-foreground">
              No account is required to practice DSA, explore topics, bookmark problems or track
              your local progress.
            </p>
          </div>
        </div>

        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
