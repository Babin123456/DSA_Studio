import { createFileRoute, Link, Navigate, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, UserPlus, UserCheck } from "lucide-react";
import { getCardPreview } from "@/lib/card-preview.functions";
import { useAuth } from "@/hooks/useAuth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cardSchema, isProfilePathSegment } from "@/lib/studio-card";
import { profileUrlSegment, resolvePublicProfileRoute } from "@/lib/public-profile";
import { ProfileCard, ShareCard } from "@/components/profile/ProfileCard";
import { ProfileConnections } from "@/components/profile/ProfileConnections";
import { Button } from "@/components/ui/button";
import { ProfileHeading, ProfileLearning } from "@/components/profile/ProfileOverview";
import { UNIQUE_PROBLEM_IDS } from "@/data/problems";

export const Route = createFileRoute("/profile/$slug")({
  loader: async ({ params }) => {
    const preview = await getCardPreview({ data: params.slug });
    if (preview && preview.urlSegment !== params.slug) {
      throw redirect({ to: "/profile/$slug", params: { slug: preview.urlSegment }, replace: true });
    }
    return preview;
  },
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
  const preview = Route.useLoaderData();
  const { user, status } = useAuth();
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["public-profile", slug, user?.id],
    enabled: typeof window !== "undefined" && status !== "loading",
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      if (!isProfilePathSegment(slug)) return null;
      const db = getSupabaseBrowserClient();
      const route = preview ? undefined : await resolvePublicProfileRoute(db, slug);
      const params = { identifier: preview?.profileId ?? route?.profile_id ?? slug };
      const current = await db.rpc("read_profile_page", params).maybeSingle();
      const legacy = current.error?.code === "PGRST202";
      const result = legacy
        ? await db.rpc("read_public_profile_by_identifier", params).maybeSingle()
        : current;
      if (result.error) throw result.error;
      if (!result.data) return null;
      const row = result.data as {
        profile_id: string;
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
        created_at?: string;
        activity?: Record<string, number>;
        card_slug?: string | null;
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
        urlSegment: preview?.urlSegment ?? profileUrlSegment(row.profile_id, row.username, route),
        publicHandle: preview?.publicHandle ?? route?.public_handle,
        legacy,
        snapshot: cardSchema.safeParse(row.snapshot).data ?? null,
      };
    },
  });
  const follow = useMutation({
    mutationFn: async (row: NonNullable<typeof profile.data>) => {
      const target = row.legacy ? row.card_slug : row.profile_id;
      if (!target) return;
      const rel = getSupabaseBrowserClient().from(
        row.legacy ? "studio_follows" : "profile_follows",
      );
      const { error } = await (row.following
        ? rel.delete().eq("target", target)
        : row.legacy
          ? rel.insert({ target })
          : rel.upsert({ target }, { onConflict: "follower,target", ignoreDuplicates: true }));
      if (error && !(row.legacy && error.code === "23505")) throw error;
    },
    onSuccess: async (_, row) => {
      await Promise.all([
        profile.refetch(),
        queryClient.invalidateQueries({ queryKey: ["profile-connections", row.profile_id] }),
        queryClient.invalidateQueries({ queryKey: ["profile-connections", user?.id] }),
      ]);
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
  if (slug !== row.urlSegment) {
    return <Navigate to="/profile/$slug" params={{ slug: row.urlSegment }} replace />;
  }
  const canFollow = !row.legacy || Boolean(row.card_slug);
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
        username={row.publicHandle ?? row.username}
        avatarUrl={row.avatar_url}
        createdAt={row.created_at}
        action={
          row.mine ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/profile" search={{ edit: true }}>
                <Pencil /> Edit profile
              </Link>
            </Button>
          ) : !canFollow ? null : user ? (
            <Button
              size="sm"
              variant={row.following ? "outline" : "default"}
              disabled={follow.isPending}
              onClick={() => follow.mutate(row)}
            >
              {row.following ? <UserCheck /> : <UserPlus />}
              {row.following ? "Unfollow" : "Follow"}
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link to="/login" search={{ next: "/profile/" + row.urlSegment }}>
                <UserPlus /> Follow
              </Link>
            </Button>
          )
        }
      >
        <ProfileConnections
          key={row.profile_id}
          profileId={row.profile_id}
          name={name}
          followers={row.followers}
          legacy={row.legacy}
        />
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
          <ShareCard slug={row.urlSegment} />
        </div>
      </section>
      <ProfileLearning stats={progressStats} activity={row.activity} />
    </div>
  );
}
