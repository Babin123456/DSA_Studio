import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Pencil, UserPlus, UserCheck } from "lucide-react";
import { getCardPreview } from "@/lib/card-preview.functions";
import { useAuth } from "@/hooks/useAuth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cardSchema, isProfilePathSegment, profilePathFor } from "@/lib/studio-card";
import { ProfileCard, ShareCard } from "@/components/profile/ProfileCard";
import { Button } from "@/components/ui/button";
import { ProfileHeading, ProfileLearning } from "@/components/profile/ProfileOverview";
import { UNIQUE_PROBLEM_IDS } from "@/data/problems";

export const Route = createFileRoute("/profile/$slug")({
  loader: ({ params }) => getCardPreview({ data: params.slug }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData?.title ?? "Coding profile | DSA Studio" },
      { name: "robots", content: "noindex" },
      ...(loaderData
        ? [
            { property: "og:title", content: loaderData.title },
            { property: "og:description", content: loaderData.description },
            { property: "og:image", content: loaderData.image },
            { property: "og:type", content: "profile" },
            { name: "twitter:card", content: "summary" },
            { name: "twitter:title", content: loaderData.title },
            { name: "twitter:description", content: loaderData.description },
            { name: "twitter:image", content: loaderData.image },
          ]
        : []),
    ],
  }),
  component: PublicCard,
});
function PublicCard() {
  const { slug } = Route.useParams();
  const { user, status } = useAuth();
  const profile = useQuery({
    queryKey: ["public-profile", slug, user?.id],
    enabled: typeof window !== "undefined" && status !== "loading",
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      if (!isProfilePathSegment(slug)) return null;
      const { data, error } = await getSupabaseBrowserClient()
        .rpc("read_profile_page", { identifier: slug })
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = data as {
        profile_id: string;
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
        created_at: string;
        activity: Record<string, number>;
        snapshot: unknown | null;
        saved_at: string | null;
        mine: boolean;
        following: boolean;
        followers: number;
        solved: number;
        active_days: number;
        current_streak: number;
        longest_streak: number;
      };
      return {
        ...row,
        snapshot: cardSchema.safeParse(row.snapshot).data ?? null,
      };
    },
  });
  const follow = useMutation({
    mutationFn: async ({ target, following }: { target: string; following: boolean }) => {
      const rel = getSupabaseBrowserClient().from("profile_follows");
      const { error } = await (following
        ? rel.delete().eq("target", target)
        : rel.upsert({ target }, { onConflict: "follower,target", ignoreDuplicates: true }));
      if (error) throw error;
    },
    onSuccess: async () => {
      await profile.refetch();
    },
  });
  if (profile.isPending) return <p role="status">Loading profile…</p>;
  if (profile.isError)
    return (
      <div>
        Profile unavailable.{" "}
        <Button variant="outline" onClick={() => void profile.refetch()}>
          Retry
        </Button>
      </div>
    );
  if (!profile.data) return <p role="status">This profile is unavailable.</p>;
  const row = profile.data;
  const name = row.display_name?.trim() || row.username || row.snapshot?.name || "DSA Learner";
  const progressStats = {
    solved: row.solved,
    total: UNIQUE_PROBLEM_IDS.length,
    currentStreak: row.current_streak,
    longestStreak: row.longest_streak,
    activeDays: row.active_days,
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
      <ProfileHeading
        name={name}
        username={row.username}
        avatarUrl={row.avatar_url}
        createdAt={row.created_at}
        action={
          row.mine ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/profile">
                <Pencil /> Edit profile
              </Link>
            </Button>
          ) : user ? (
            <Button
              size="sm"
              variant={row.following ? "outline" : "default"}
              disabled={follow.isPending}
              onClick={() => follow.mutate({ target: row.profile_id, following: row.following })}
            >
              {row.following ? <UserCheck /> : <UserPlus />}
              {row.following ? "Unfollow" : "Follow"}
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link to="/login" search={{ next: "/profile/" + slug }}>
                <UserPlus /> Follow
              </Link>
            </Button>
          )
        }
      >
        <p aria-live="polite" className="mt-4 text-sm text-muted-foreground">
          {row.followers} {row.followers === 1 ? "follower" : "followers"}
        </p>
        {follow.isError && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            Could not change your follow. Try again.
          </p>
        )}
      </ProfileHeading>

      <section className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Profile card</h2>
        <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
          {row.snapshot ? (
            <ProfileCard
              card={{ ...row.snapshot, stats: progressStats }}
              date={row.saved_at ?? undefined}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No published coding profiles yet.</p>
          )}
          <ShareCard slug={profilePathFor(row.username, row.profile_id)} />
        </div>
      </section>
      <ProfileLearning stats={progressStats} activity={row.activity} />
    </div>
  );
}
