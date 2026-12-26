import { useState } from "react";
import { Github, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import type { OAuthProvider } from "@/lib/auth/types";

const labels = { google: "Google", github: "GitHub" } as const;
const providers: OAuthProvider[] =
  import.meta.env.VITE_GOOGLE_AUTH_ENABLED !== "false" ? ["google", "github"] : ["github"];

export function OAuthSignInButtons({
  next = "/",
  githubOnly = false,
}: {
  next?: string;
  githubOnly?: boolean;
}) {
  const { signInWithOAuth, status } = useAuth();

  const [loading, setLoading] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn(provider: OAuthProvider) {
    setLoading(provider);
    setError(null);

    try {
      await signInWithOAuth(provider, next);
    } catch {
      setError("Unable to sign in with " + labels[provider] + ". Please try again.");
      setLoading(null);
    }
  }

  return (
    <div className="w-full space-y-3">
      {(githubOnly ? (["github"] as const) : providers).map((provider) => (
        <Button
          key={provider}
          type="button"
          className="w-full gap-2 bg-background"
          variant="outline"
          size="lg"
          onClick={() => void handleSignIn(provider)}
          disabled={Boolean(loading) || status === "unavailable"}
          aria-busy={loading === provider}
        >
          {loading === provider ? (
            <Loader2 className="size-4 animate-spin" />
          ) : provider === "github" ? (
            <Github className="size-4" />
          ) : (
            <GoogleIcon />
          )}

          {loading === provider
            ? "Redirecting to " + labels[provider] + "…"
            : "Continue with " + labels[provider]}
        </Button>
      ))}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {status === "unavailable" && (
        <p className="text-sm text-muted-foreground">
          {githubOnly
            ? "GitHub sign-in is currently unavailable."
            : "Authentication is currently unavailable. You can continue as a guest."}
        </p>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-4">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.22 5.48-4.73 7.14l7.75 6.01c4.53-4.18 7.02-10.33 7.02-17.62Z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24.08 24.08 0 0 0 0 21.56l7.98-6.19Z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.96-5.83l-7.75-6.01A14.54 14.54 0 0 1 24 38.5c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
      />
    </svg>
  );
}
