import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/auth.functions";
import type { CopySheetResult } from "@/lib/sheets";
import { copySharedSheet } from "@/lib/sheets.functions";

function describe(result: CopySheetResult) {
  if (result.status === "unavailable")
    return "This sheet is no longer available. Its link may have expired or been revoked.";
  if (result.status === "exists") return "You already have a copy of this sheet.";
  if (!result.omitted) return "Saved a private copy.";
  return `Saved a private copy without ${result.omitted} ${
    result.omitted === 1 ? "problem that is" : "problems that are"
  } no longer in the catalog.`;
}

export function CopySharedSheet({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CopySheetResult | null>(null);
  const [error, setError] = useState("");

  async function copy() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      if (await getCurrentUser()) {
        setResult(await copySharedSheet({ data: token }));
      } else {
        // Shared pages load without the workspace session, so leave with a full page load.
        window.location.assign(`/login?next=${encodeURIComponent(`/s/${token}`)}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to copy this sheet. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-2">
      <Button type="button" variant="outline" aria-disabled={busy} onClick={() => void copy()}>
        <Copy aria-hidden="true" /> {busy ? "Copying…" : "Copy to My Sheets"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Saves a private draft you can edit. You need to be signed in.
      </p>
      <p role="status" className="text-sm">
        {result && (
          <>
            {describe(result)}{" "}
            {result.status !== "unavailable" && (
              <a href="/sheets" className="font-medium text-primary underline underline-offset-4">
                Open My Sheets
              </a>
            )}
          </>
        )}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
