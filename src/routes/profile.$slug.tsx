import { lazy, Suspense, useRef, useState, type MouseEvent } from "react";
import { createFileRoute, Link, Navigate, redirect, useRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, UserPlus, UserCheck } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { CARD_STATS_REFRESH_MS, cardSchema, isProfilePathSegment } from "@/lib/studio-card";
import { fetchPublishedCardStats } from "@/lib/studio-card.functions";
import { profileUrlSegment, resolvePublicProfileRoute } from "@/lib/public-profile";
import { ProfileCard, ShareCard } from "@/components/profile/ProfileCard";
import { ProfileCommunity } from "@/components/profile/ProfileCommunity";
import { ProfileConnections } from "@/components/profile/ProfileConnections";
import type { SavedCard } from "@/components/profile/CardStudio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ProfileActivity,
  ProfileHeading,
  ProfileLearning,
} from "@/components/profile/ProfileOverview";
import { UNIQUE_PROBLEM_IDS } from "@/data/problems";

const loadCardPreview = createIsomorphicFn()
  .server(async (slug: string) => {
    const { getCardPreview } = await import("@/lib/card-preview.server");
    return getCardPreview(slug);
  })
  .client(() => null);
const CardStudio = lazy(() =>
  import("@/components/profile/CardStudio").then(({ CardStudio }) => ({ default: CardStudio })),
);
const ProfileDetailsEditor = lazy(() =>
  import("@/components/profile/ProfileDetailsEditor").then(({ ProfileDetailsEditor }) => ({
    default: ProfileDetailsEditor,
  })),
);

export const Route = createFileRoute("/profile/$slug")({
  validateSearch: (search): { edit?: boolean } => (search.edit === true ? { edit: true } : {}),
  loaderDeps: ({ search }) => ({ edit: search.edit }),
  loader: async ({ params, deps }) => {
    const preview = await loadCardPreview(params.slug);
    if (preview && preview.urlSegment !== params.slug) {
      throw redirect({
        to: "/profile/$slug",
        params: { slug: preview.urlSegment },
        search: deps,
        replace: true,
      });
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
            { property: "og:image:width", content: "512" },
            { property: "og:image:height", content: "512" },
            { property: "og:image:alt", content: "DSA Studio logo" },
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
  const { user } = useAuth();
  return <PublicCardContent key={`${slug}:${user?.id ?? "guest"}`} />;
}

function PublicCardContent() {
  const { slug } = Route.useParams();
  const { edit } = Route.useSearch();
  const preview = Route.useLoaderData();
  const { user, status } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<{ slug: string; kind: "profile" | "card" } | null>(
    edit ? { slug, kind: "profile" } : null,
  );
  const [saving, setSaving] = useState(false);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const profileKey = ["public-profile", slug, user?.id] as const;
  const profile = useQuery({
    queryKey: profileKey,
    enabled: typeof window !== "undefined" && status !== "loading",
    retry: false,
    gcTime: 2 * 60_000,
    staleTime: 30_000,
    refetchInterval: 60_000,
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
      const data = {
        ...row,
        urlSegment: preview?.urlSegment ?? profileUrlSegment(row.profile_id, row.username, route),
        publicHandle: preview?.publicHandle ?? route?.public_handle,
        legacy,
        snapshot: cardSchema.safeParse(row.snapshot).data ?? null,
      };
      if (data.urlSegment !== slug) {
        const canonicalKey = ["public-profile", data.urlSegment, user?.id];
        if (!queryClient.getQueryData(canonicalKey)) queryClient.setQueryData(canonicalKey, data);
      }
      return data;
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
        queryClient.invalidateQueries({ queryKey: profileKey }),
        queryClient.invalidateQueries({ queryKey: ["profile-connections", row.profile_id] }),
        queryClient.invalidateQueries({ queryKey: ["profile-connections", user?.id] }),
      ]);
    },
  });
  const accounts = profile.data?.snapshot?.links;
  const profileId = profile.data?.profile_id;
  const stats = useQuery({
    queryKey: [
      "published-card-stats",
      profileId,
      accounts?.map(({ site, handle }) => [site, handle]),
    ],
    enabled: Boolean(profileId && accounts?.length),
    staleTime: CARD_STATS_REFRESH_MS,
    refetchInterval: (query) =>
      query.state.status === "error" || query.state.data?.some(({ stale }) => stale)
        ? 60_000
        : CARD_STATS_REFRESH_MS,
    retry: false,
    queryFn: () => fetchPublishedCardStats({ data: profileId! }),
  });
  const referral = useMutation({
    mutationFn: async () => {
      const { data, error } = await getSupabaseBrowserClient().rpc("get_or_create_referral_code");
      if (error || typeof data !== "string") throw new Error("Could not create a referral link.");
      const url = new URL(`/r/${data}`, window.location.origin).href;
      try {
        await navigator.clipboard.writeText(url);
        return { url, copied: true };
      } catch {
        return { url, copied: false };
      }
    },
  });
  if (profile.isPending) return <p role="status">Loading profile…</p>;
  if (profile.isError && !profile.data)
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
    return (
      <Navigate to="/profile/$slug" params={{ slug: row.urlSegment }} search={{ edit }} replace />
    );
  }
  const owner = row.mine && user?.id === row.profile_id;
  const editing = owner && panel?.slug === slug ? panel.kind : null;
  const canFollow = !row.legacy || Boolean(row.card_slug);
  const name = row.display_name?.trim() || row.username || row.snapshot?.name || "DSA Learner";
  const progressStats = {
    solved: row.solved,
    total: UNIQUE_PROBLEM_IDS.length,
    currentStreak: row.current_streak,
    longestStreak: row.longest_streak,
    activeDays: row.active_days,
  };
  const links = row.snapshot?.links.map(
    (account) =>
      stats.data?.find(({ site, handle }) => site === account.site && handle === account.handle)
        ?.stats ?? account,
  );
  const staleStats = row.snapshot?.links.some((account) => {
    const fresh = stats.data?.find(
      ({ site, handle }) => site === account.site && handle === account.handle,
    );
    return !fresh || fresh.stale;
  });

  function openEditor(event: MouseEvent<HTMLButtonElement>, kind: "profile" | "card") {
    editTrigger.current = event.currentTarget;
    setPanel({ slug, kind });
  }

  function closeEditor(publicHandle?: string) {
    setPanel(null);
    if (publicHandle || edit) {
      void router.navigate({
        to: "/profile/$slug",
        params: { slug: publicHandle ?? slug },
        search: {},
        replace: true,
      });
    }
  }

  function saveCard(card: SavedCard) {
    queryClient.setQueryData<typeof row>(
      profileKey,
      (current) =>
        current && {
          ...current,
          snapshot: card.published ? card.snapshot : null,
          saved_at: card.saved_at,
        },
    );
    void profile.refetch();
    void queryClient.invalidateQueries({ queryKey: ["published-card-stats", row.profile_id] });
    closeEditor();
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
      <ProfileHeading
        name={name}
        username={row.publicHandle ?? row.username}
        avatarUrl={row.avatar_url}
        createdAt={row.created_at}
        summary={<ProfileLearning stats={progressStats} />}
        action={
          owner ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={(event) => openEditor(event, "profile")}>
                <Pencil /> Edit profile
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={referral.isPending}
                onClick={() => referral.mutate()}
              >
                Copy referral link
              </Button>
            </div>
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
        {owner && referral.isError && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            Could not create a referral link. Try again.
          </p>
        )}
        {owner &&
          referral.data &&
          (referral.data.copied ? (
            <p role="status" className="mt-2 text-sm">
              Referral link copied.
            </p>
          ) : (
            <Input
              readOnly
              value={referral.data.url}
              aria-label="Referral link"
              onFocus={(event) => event.target.select()}
            />
          ))}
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

      <ProfileActivity activity={row.activity} />

      {/* Card and community sit side by side on wide screens; the card fills the row alone
          when the community section has nothing to show. */}
      <div className="grid items-start gap-5 lg:grid-cols-2 lg:[&>:only-child]:col-span-2">
        <section className="@container min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Profile card</h2>
            {owner && (
              <Button size="sm" variant="outline" onClick={(event) => openEditor(event, "card")}>
                {row.snapshot ? (
                  <>
                    <Pencil /> Edit card
                  </>
                ) : (
                  <>
                    <Plus /> Manage card
                  </>
                )}
              </Button>
            )}
          </div>
          <div className="grid items-start gap-6 @3xl:grid-cols-[1.15fr_1fr]">
            {row.snapshot ? (
              <div className="min-w-0 space-y-2">
                <ProfileCard
                  card={{ ...row.snapshot, stats: progressStats, links: links ?? [] }}
                  date={row.saved_at ?? undefined}
                />
                {staleStats && (
                  <p role="status" className="text-xs text-muted-foreground">
                    {stats.isPending
                      ? "Refreshing platform stats…"
                      : "Some platform stats show the last available values."}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No published coding profiles yet.</p>
            )}
            <ShareCard slug={row.urlSegment} />
          </div>
        </section>
        <ProfileCommunity profileId={row.profile_id} owner={owner} />
      </div>
      {owner && (
        <Dialog
          open={editing !== null}
          onOpenChange={(open) => {
            if (!open && !saving) closeEditor();
          }}
        >
          <DialogContent
            className={
              "max-h-[90dvh] overflow-y-auto " + (editing === "card" ? "sm:max-w-5xl" : "")
            }
            onCloseAutoFocus={(event) => {
              if (!editTrigger.current?.isConnected) return;
              event.preventDefault();
              editTrigger.current.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>{editing === "card" ? "Edit profile card" : "Edit profile"}</DialogTitle>
              <DialogDescription>
                {editing === "card"
                  ? "Choose the coding profiles and design for your card."
                  : "Manage your display name and profile link."}
              </DialogDescription>
            </DialogHeader>
            <Suspense fallback={<p role="status">Loading editor…</p>}>
              {editing === "profile" && (
                <ProfileDetailsEditor
                  owner={row.profile_id}
                  onCancel={() => closeEditor()}
                  onSaving={setSaving}
                  onSaved={(handle) => {
                    if (handle) {
                      void queryClient.invalidateQueries({ queryKey: ["public-profile", handle] });
                    }
                    closeEditor(handle);
                    if (!handle) {
                      void profile.refetch();
                      void router.invalidate();
                    }
                  }}
                />
              )}
              {editing === "card" && (
                <CardStudio
                  owner={row.profile_id}
                  name={name}
                  stats={progressStats}
                  liveLinks={links}
                  onSaving={setSaving}
                  onSaved={saveCard}
                  onCancel={() => closeEditor()}
                />
              )}
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
