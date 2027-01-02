import { useEffect } from "react";
import { WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";

export function OfflineWorkspaceStatus() {
  const online = useOnline();

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

    void navigator.serviceWorker
      .register("/offline-worker.js", { updateViaCache: "none" })
      .catch((error) => {
        console.warn("Unable to prepare the offline workspace.", error);
      });
  }, []);

  if (online) return null;

  return (
    <p
      role="status"
      className="mb-3 flex items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-sm text-muted-foreground"
    >
      <WifiOff aria-hidden="true" className="size-4 shrink-0" />
      You’re offline. Study tools use saved data. Profile, sheets and external links require a
      connection.
    </p>
  );
}
