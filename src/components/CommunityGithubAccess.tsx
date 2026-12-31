import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Github } from "lucide-react";
import { OAuthSignInButtons } from "@/components/auth/OAuthSignInButtons";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function CommunityGithubAccess({
  next,
  linkResult,
}: {
  next: string;
  linkResult?: "cancelled" | "failed";
}) {
  const { isAuthenticated } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function linkGithub() {
    setPending(true);
    setError("");
    try {
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", next);
      callback.searchParams.set("flow", "community-github");
      const { data, error } = await getSupabaseBrowserClient().auth.linkIdentity({
        provider: "github",
        options: { redirectTo: callback.toString(), skipBrowserRedirect: true },
      });
      if (error?.code === "identity_already_exists") {
        setError("That GitHub account is already linked to a different Studio account.");
      } else if (error?.code === "manual_linking_disabled") {
        setError("GitHub linking is currently unavailable. Contact Studio support for help.");
      } else if (error || !data.url) {
        setError("Could not connect to GitHub. Try again.");
      } else {
        window.location.assign(data.url);
        return;
      }
    } catch {
      setError("Could not connect to GitHub. Try again.");
    }
    setPending(false);
  }

  if (!isAuthenticated) return <OAuthSignInButtons next={next} githubOnly />;

  const message =
    error ||
    (linkResult === "cancelled"
      ? "GitHub connection was cancelled."
      : linkResult === "failed"
        ? "GitHub could not be linked. Try again or contact Studio support."
        : "");
  return (
    <div className="space-y-3">
      <Button type="button" size="lg" onClick={() => void linkGithub()} disabled={pending}>
        <Github aria-hidden="true" />
        {pending ? "Opening GitHub…" : "Connect GitHub"}
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {message && (
        <Link to="/help" className="text-sm font-medium underline underline-offset-4">
          Get help
        </Link>
      )}
    </div>
  );
}
