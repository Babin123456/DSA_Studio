import { Link } from "@tanstack/react-router";
import { Crown } from "lucide-react";
import { Button } from "@/components/ui/button";

export function GoProLink() {
  return (
    <Button asChild variant="outline" size="sm" className="size-9 shrink-0 px-0 sm:h-8 sm:w-auto sm:gap-1.5 sm:px-3">
      <Link to="/pricing" search={{}} title="Go Pro">
        <Crown aria-hidden="true" className="size-3.5" />
        <span className="sr-only sm:not-sr-only">Go Pro</span>
      </Link>
    </Button>
  );
}
