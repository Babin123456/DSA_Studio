import { useState } from "react";

import { LogIn, LogOut, UserRound, Loader2 } from "lucide-react";

import { Link, useRouterState } from "@tanstack/react-router";

import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LayoutDashboard } from "lucide-react";

export function UserMenu() {
  const { user, isLoading, isAuthenticated, signOut } = useAuth();
  const next = useRouterState({ select: ({ location }) => location.href });

  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setSigningOut(true);
    setError(null);

    try {
      const result = await signOut();

      if (result === "cancelled") {
        setSigningOut(false);
        return;
      }
    } catch {
      setError("Sign-out failed. Please try again.");
      setSigningOut(false);
    }
  }

  if (isLoading) {
    return (
      <Button variant="ghost" size="icon" disabled aria-label="Loading authentication">
        <Loader2 className="size-4 animate-spin" />
      </Button>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <Button asChild size="sm" className="shrink-0 gap-1.5">
        <Link to="/login" search={{ next }}>
          <LogIn aria-hidden="true" className="hidden size-4 sm:block" />
          Log in / Sign up
        </Link>
      </Button>
    );
  }

  const displayName = user.name ?? user.username ?? "DSA Studio user";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 rounded-full"
          aria-label="Open account menu"
        >
          <Avatar className="size-8">
            <AvatarImage src={user.avatarUrl ?? undefined} alt={displayName} />

            <AvatarFallback>
              <UserRound className="size-4" />
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <div className="flex flex-col gap-1">
            <p className="truncate font-medium">{displayName}</p>

            {user.email && (
              <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
            )}

            {user.username && (
              <p className="text-xs font-normal text-muted-foreground">@{user.username}</p>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link to="/profile/$slug" params={{ slug: user.id }} className="cursor-pointer">
            <UserRound className="mr-2 size-4" />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/workspace" className="cursor-pointer">
            <LayoutDashboard className="mr-2 size-4" />
            My Workspace
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />

        {error && (
          <p role="alert" className="p-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <DropdownMenuItem
          disabled={signingOut}
          onSelect={(event) => {
            event.preventDefault();
            void handleSignOut();
          }}
          className="cursor-pointer text-destructive"
        >
          {signingOut ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            <LogOut className="mr-2 size-4" />
          )}

          {signingOut ? "Signing out..." : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
