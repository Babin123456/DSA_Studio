import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Gamepad2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { Arcade } from "./Arcade";
import {
  clearChallengeFromLocation,
  parseChallengeFromSearch,
  type ChallengeParseResult,
} from "./challenge";
import { useBreakReminder } from "./useBreakReminder";

export function MiniGames() {
  const [open, setOpen] = useState(false);
  const [challengeResult, setChallengeResult] = useState<ChallengeParseResult | undefined>(
    undefined,
  );
  const reminder = useBreakReminder();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseChallengeFromSearch(window.location.search);
    if (parsed.status !== "none") {
      setChallengeResult(parsed);
      reminder.dismiss();
      setOpen(true);
    }
    // Only auto-open once on initial mount for incoming challenge links.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeOpen(next: boolean) {
    if (next) reminder.dismiss();
    else {
      setChallengeResult(undefined);
      clearChallengeFromLocation();
    }
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          title="Mini games"
          aria-label="Mini games"
          className="size-8 shrink-0 cursor-pointer gap-1.5 px-0 text-muted-foreground sm:size-10 2xl:w-auto 2xl:px-2"
        >
          <Gamepad2 className="size-[18px]" />
          <span className="hidden 2xl:inline">Mini games</span>
        </Button>
      </DialogTrigger>
      {reminder.show &&
        createPortal(
          <aside
            aria-label="Break reminder"
            aria-live="polite"
            className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-2xl border bg-card p-3 text-sm text-card-foreground shadow-lg motion-safe:animate-in motion-safe:slide-in-from-bottom-3"
          >
            <Gamepad2 className="size-5 text-primary" />
            <div>
              <p className="font-semibold">Need a break?</p>
              <button
                onClick={() => changeOpen(true)}
                className="cursor-pointer text-primary hover:underline"
              >
                Try mini games
              </button>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Dismiss break reminder"
              onClick={reminder.dismiss}
            >
              <X />
            </Button>
          </aside>,
          document.body,
        )}
      {open && (
        <Arcade
          initialChallengeResult={challengeResult}
          onClearChallenge={() => setChallengeResult(undefined)}
        />
      )}
    </Dialog>
  );
}
