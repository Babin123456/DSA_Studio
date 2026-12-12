import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { UserPlus, UserCheck } from "lucide-react";
import { getCardPreview } from "@/lib/card-preview.functions";
import { useAuth } from "@/hooks/useAuth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cardSchema, isProfilePathSegment, profilePathFor } from "@/lib/studio-card";
import { ProfileCard, ShareCard } from "@/components/profile/ProfileCard";
import { Button } from "@/components/ui/button";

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
  const card = useQuery({
    queryKey: ["public-card", slug, user?.id],
    enabled: typeof window !== "undefined" && status !== "loading",
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      if (!isProfilePathSegment(slug)) return null;
      const { data, error } = await getSupabaseBrowserClient()
        .rpc("read_studio_card_by_identifier", { identifier: slug })
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = data as {
        slug: string;
        username: string | null;
        snapshot: unknown;
        saved_at: string;
        mine: boolean;
        following: boolean;
        followers: number;
      };
      return { ...row, snapshot: cardSchema.parse(row.snapshot) };
    },
  });
  const follow = useMutation({
    mutationFn: async (following: boolean) => {
      const target = card.data?.slug;
      if (!target) throw new Error("Profile is unavailable.");
      const rel = getSupabaseBrowserClient().from("studio_follows");
      const { error } = await (following
        ? rel.delete().eq("target", target)
        : rel.insert({ target }));
      if (error) throw error;
      await card.refetch();
    },
  });
  if (card.isPending) return <p role="status">Loading profile…</p>;
  if (card.isError)
    return (
      <div>
        Profile unavailable.{" "}
        <Button variant="outline" onClick={() => void card.refetch()}>
          Retry
        </Button>
      </div>
    );
  if (!card.data) return <p role="status">This profile is private or unavailable.</p>;
  const { snapshot, mine, followers, following, saved_at, slug: cardId, username } = card.data;
  const publicSlug = profilePathFor(username, cardId);
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold [overflow-wrap:anywhere]">{snapshot.name}</h1>
        <span className="text-xs text-muted-foreground">
          Updated {new Date(saved_at).toLocaleDateString("en", { dateStyle: "medium" })}
        </span>
      </div>
      <dl aria-label="Published progress" className="grid grid-cols-3 gap-2">
        {[
          ["Solved", snapshot.stats.solved],
          ["Day streak", snapshot.stats.currentStreak],
          ["Active days", snapshot.stats.activeDays],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-surface p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <ProfileCard card={snapshot} date={saved_at} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          {followers} {followers === 1 ? "follower" : "followers"}
        </span>
        {mine ? (
          <Button asChild>
            <Link to="/profile" search={{ edit: true }}>
              Manage profile
            </Link>
          </Button>
        ) : user ? (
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
        ) : (
          <Button asChild>
            <Link to="/login" search={{ next: "/profile/" + slug }}>
              Sign in to follow
            </Link>
          </Button>
        )}
      </div>
      {follow.isError && <p role="alert">Could not change your follow. Try again.</p>}
      <ShareCard slug={publicSlug} />
    </div>
  );
}
