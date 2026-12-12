import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { UserPlus, UserCheck } from "lucide-react";
import { getCardPreview } from "@/lib/card-preview.functions";
import { useAuth } from "@/hooks/useAuth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cardSchema, isProfilePathSegment, profilePathFor } from "@/lib/studio-card";
import { ProfileCard, ShareCard } from "@/components/profile/ProfileCard";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
        .rpc("read_public_profile_by_identifier", { identifier: slug })
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = data as {
        profile_id: string;
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
        card_slug: string | null;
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
        snapshot: row.snapshot ? cardSchema.parse(row.snapshot) : null,
      };
    },
  });
  const follow = useMutation({
    mutationFn: async (following: boolean) => {
      const target = profile.data?.card_slug;
      if (!target) throw new Error("This profile does not have a published card.");
      const rel = getSupabaseBrowserClient().from("studio_follows");
      const { error } = await (following
        ? rel.delete().eq("target", target)
        : rel.insert({ target }));
      if (error) throw error;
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
  const {
    profile_id,
    username,
    display_name,
    avatar_url,
    card_slug,
    snapshot,
    saved_at,
    mine,
    followers,
    following,
    solved,
    active_days,
    current_streak,
    longest_streak,
  } = profile.data;
  const name = display_name?.trim() || username || "DSA Learner";
  const publicSlug = profilePathFor(username, profile_id);
  const progressStats = {
    solved,
    total: UNIQUE_PROBLEM_IDS.length,
    currentStreak: current_streak,
    longestStreak: longest_streak,
    activeDays: active_days,
  };
  const publicCard = snapshot ? { ...snapshot, stats: progressStats } : null;
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 py-6">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="size-14 shrink-0">
            <AvatarImage src={avatar_url ?? undefined} alt={name} />
            <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold">{name}</h1>
            {username && <p className="text-sm text-muted-foreground">@{username}</p>}
          </div>
        </div>
        {mine && (
          <Button asChild size="sm" variant="outline">
            <Link to="/profile" search={{ edit: true }}>
              Manage profile
            </Link>
          </Button>
        )}
      </section>
      <dl aria-label="Public progress" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          ["Solved", progressStats.solved],
          ["Total problems", progressStats.total],
          ["Day streak", progressStats.currentStreak],
          ["Best streak", progressStats.longestStreak],
          ["Active days", progressStats.activeDays],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-surface p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {publicCard ? (
        <ProfileCard card={publicCard} date={saved_at ?? undefined} />
      ) : (
        <section className="space-y-2 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Coding profile card</h2>
          <p className="text-sm text-muted-foreground">
            {mine
              ? "Your public profile is ready. Add coding profile links whenever you like."
              : "This user has not added coding profile links yet."}
          </p>
          {mine && (
            <Button asChild size="sm" variant="outline">
              <Link to="/profile" search={{ edit: true }}>
                Add coding profiles
              </Link>
            </Button>
          )}
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          {followers} {followers === 1 ? "follower" : "followers"}
        </span>
        {card_slug && !mine && user ? (
          <Button
            variant={following ? "outline" : "default"}
            disabled={follow.isPending}
            onClick={() => follow.mutate(following)}
          >
            {following ? (
              <>
                <UserCheck />
                Unfollow
              </>
            ) : (
              <>
                <UserPlus />
                Follow
              </>
            )}
          </Button>
        ) : card_slug && !user ? (
          <Button asChild>
            <Link to="/login" search={{ next: "/profile/" + slug }}>
              Sign in to follow
            </Link>
          </Button>
        ) : null}
      </div>
      {follow.isError && <p role="alert">Could not change your follow. Try again.</p>}
      <ShareCard slug={publicSlug} />
    </div>
  );
}
