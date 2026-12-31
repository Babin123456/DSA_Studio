import { useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Direction = "followers" | "following";
type Connection = { profile_id: string; username: string | null; display_name: string | null };
const pageSize = 25;

export function ProfileConnections({
  profileId,
  name,
  followers,
  legacy,
}: {
  profileId: string;
  name: string;
  followers: number;
  legacy: boolean;
}) {
  const [direction, setDirection] = useState<Direction | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const following = useQuery({
    queryKey: ["profile-connections", profileId, "count"],
    enabled: !legacy,
    retry: false,
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient().rpc(
        "count_public_profile_following",
        { subject_id: profileId },
      );
      if (error) throw error;
      return data as number;
    },
  });
  const followerLabel = `${followers} ${followers === 1 ? "follower" : "followers"}`;
  if (legacy) {
    return (
      <p aria-live="polite" className="mt-4 text-sm text-muted-foreground">
        {followerLabel}
      </p>
    );
  }
  const hasFollowingCount = typeof following.data === "number";
  return (
    <Dialog open={direction !== null} onOpenChange={(open) => !open && setDirection(null)}>
      <div aria-live="polite" className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setDirection("followers");
          }}
        >
          {followerLabel}
        </Button>
        {hasFollowingCount ? (
          <Button
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setDirection("following");
            }}
          >
            {following.data} following
          </Button>
        ) : (
          following.isError && (
            <span className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              <span>Following count unavailable.</span>
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={() => void following.refetch()}
              >
                Retry following count
              </Button>
            </span>
          )
        )}
      </div>
      <DialogContent
        className="max-h-[85dvh] overflow-y-auto"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{name}’s connections</DialogTitle>
          <DialogDescription>See who follows this profile and who they follow.</DialogDescription>
        </DialogHeader>
        {direction && (
          <Tabs defaultValue={direction}>
            <TabsList aria-label="Profile connections">
              <TabsTrigger value="followers">Followers</TabsTrigger>
              <TabsTrigger value="following">Following</TabsTrigger>
            </TabsList>
            <TabsContent value="followers">
              <ConnectionList profileId={profileId} direction="followers" />
            </TabsContent>
            <TabsContent value="following">
              <ConnectionList profileId={profileId} direction="following" />
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ConnectionList({ profileId, direction }: { profileId: string; direction: Direction }) {
  const query = useInfiniteQuery({
    queryKey: ["profile-connections", profileId, direction],
    initialPageParam: null as string | null,
    retry: false,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await getSupabaseBrowserClient()
        .rpc("read_public_profile_connections", {
          subject_id: profileId,
          direction,
          after_id: pageParam,
        })
        .abortSignal(signal);
      if (error) throw error;
      return data as Connection[];
    },
    getNextPageParam: (page) => (page[pageSize] ? page[pageSize - 1].profile_id : undefined),
  });
  const rows = query.data?.pages.flatMap((page) => page.slice(0, pageSize)) ?? [];
  if (query.isPending) return <p role="status">Loading profiles…</p>;
  return (
    <div className="space-y-3">
      {rows.length > 0 && (
        <ul className="divide-y divide-border">
          {rows.map(({ profile_id, username, display_name }) => (
            <li key={profile_id}>
              <DialogClose asChild>
                <Link
                  to="/profile/$slug"
                  params={{ slug: profile_id }}
                  className="block rounded-md px-2 py-2 text-sm break-all hover:bg-muted focus-visible:outline-ring"
                >
                  <span className="block font-medium">
                    {display_name?.trim() || username || "DSA Learner"}
                  </span>
                  {username && <span className="block text-muted-foreground">@{username}</span>}
                </Link>
              </DialogClose>
            </li>
          ))}
        </ul>
      )}
      {query.isError && (
        <div className="flex items-center gap-2">
          <p role="status">Could not load profiles.</p>
          {!query.isFetchNextPageError && (
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          )}
        </div>
      )}
      {query.hasNextPage && (
        <Button
          size="sm"
          variant="outline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage
            ? "Loading…"
            : query.isFetchNextPageError
              ? "Retry"
              : "Load more"}
        </Button>
      )}
      {!rows.length && !query.isError && (
        <p className="text-sm text-muted-foreground">
          {direction === "followers"
            ? "No followers yet."
            : "This profile isn’t following anyone yet."}
        </p>
      )}
    </div>
  );
}
