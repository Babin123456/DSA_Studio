import { useRef, useState } from "react";
import { Link, createFileRoute, redirect, useHydrated, useRouter } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  Folders,
  Pencil,
  Trophy,
} from "lucide-react";

import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CardStudio } from "@/components/profile/CardStudio";
import { ActivityHeatmap } from "@/components/profile/ActivityHeatmap";
import { getPrivateUser } from "@/lib/auth/auth.functions";
import { getProfile, updateProfile } from "@/lib/auth/profile.functions";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { ProgressBar } from "@/components/ProgressBar";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { ALL_PLACEMENTS, getProblem, TOPICS, UNIQUE_PROBLEM_IDS } from "@/data/problems";
import { getActivityStats } from "@/lib/profile-stats";
import { profilePathFor } from "@/lib/studio-card";

export const Route = createFileRoute("/_authenticated/profile")({
  validateSearch: (search): { edit?: boolean } => (search.edit === true ? { edit: true } : {}),
  loaderDeps: ({ search }) => ({ edit: search.edit }),
  loader: async ({ deps }) => {
    const [user, profile] = await Promise.all([getPrivateUser(), getProfile()]);
    if (profile?.publishedSlug && !deps.edit) {
      throw redirect({
        to: "/profile/$slug",
        params: { slug: profilePathFor(profile.username, profile.publishedSlug) },
        replace: true,
      });
    }
    return { user, profile };
  },

  head: () => ({
    meta: [{ title: "Profile | DSA Studio" }],
  }),

  component: ProfilePage,
});

const topicIds = new Map<string, Set<string>>();
for (const placement of ALL_PLACEMENTS) {
  const ids = topicIds.get(placement.topicSlug) ?? new Set<string>();
  ids.add(placement.problemId);
  topicIds.set(placement.topicSlug, ids);
}

function ProfilePage() {
  const { user, profile } = Route.useLoaderData();
  const router = useRouter();

  const progress = useProgress();
  const hydrated = useHydrated();
  const { ready } = useProgressAccess();
  const showProgress = hydrated && ready;
  const solvedIds = UNIQUE_PROBLEM_IDS.filter((id) => progress[id]?.completed);
  const solvedCount = solvedIds.length;
  const recent = solvedIds
    .filter((id) => progress[id].completedAt)
    .sort((a, b) => String(progress[b].completedAt).localeCompare(String(progress[a].completedAt)))
    .slice(0, 5);
  const topicProgress = TOPICS.flatMap(({ slug, name }) => {
    const ids = topicIds.get(slug);
    if (!ids?.size) return [];
    const solved = [...ids].filter((id) => progress[id]?.completed).length;
    return solved ? [{ slug, name, solved, total: ids.size }] : [];
  })
    .sort((a, b) => b.solved - a.solved)
    .slice(0, 5);

  const stats = getActivityStats(progress);
  const statCards = [
    { label: "Solved", value: solvedCount, icon: CheckCircle2 },
    {
      label: "Current streak",
      value: `${stats.currentStreak} ${stats.currentStreak === 1 ? "day" : "days"}`,
      icon: Flame,
    },
    {
      label: "Longest streak",
      value: `${stats.longestStreak} ${stats.longestStreak === 1 ? "day" : "days"}`,
      icon: Trophy,
    },
    { label: "Active days", value: stats.activeDays, icon: CalendarDays },
  ];

  const name = profile?.displayName ?? user.name ?? user.username ?? "DSA Learner";

  const [open, setOpen] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editSessionRef = useRef(0);

  const joinDate = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString("en", {
        timeZone: "UTC",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  function handleOpenChange(next: boolean) {
    if (next) {
      // Bump the session counter each time the modal opens so any in-flight
      // save from a previous session cannot close this new one.
      editSessionRef.current += 1;
      setDisplayName(profile?.displayName ?? "");
      setBio(profile?.bio ?? "");
      setError(null);
    }
    setOpen(next);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const mySession = editSessionRef.current;
    setSaving(true);
    setError(null);

    try {
      await updateProfile({ data: { displayName, bio } });
      await router.invalidate();
      // Only close the dialog if the user hasn't opened a newer edit session
      // while this save was in flight.
      if (editSessionRef.current === mySession) setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
      <section className="rounded-2xl border border-primary/20 bg-linear-to-br from-primary/10 via-card to-card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar className="size-16 ring-2 ring-primary/25 sm:size-20">
              <AvatarImage src={user.avatarUrl ?? undefined} alt={name} />
              <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>

            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold">{name}</h1>
              <p className="text-sm text-muted-foreground">@{user.username ?? "user"}</p>
              {joinDate && <p className="text-xs text-muted-foreground">Joined {joinDate}</p>}
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={() => handleOpenChange(true)}>
            <Pencil className="mr-2 size-4" />
            Edit profile
          </Button>
        </div>

        {profile?.bio && (
          <p className="mt-4 max-w-2xl text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
            {profile.bio}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link to="/study">
              <BookOpen /> Study session
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/sheets">
              <Folders /> My sheets
            </Link>
          </Button>
        </div>
      </section>

      <CardStudio
        key={user.id}
        owner={user.id}
        username={profile?.username}
        onPublished={(slug) =>
          void router.navigate({
            to: "/profile/$slug",
            params: { slug: profilePathFor(profile?.username, slug) },
          })
        }
        name={name}
        stats={
          showProgress ? { ...stats, solved: solvedCount, total: UNIQUE_PROBLEM_IDS.length } : null
        }
      />
      {showProgress ? (
        <>
          <section aria-label="Learning stats" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {statCards.map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-2xl border border-border bg-card p-5">
                <Icon className="mb-3 size-5 text-primary" />
                <p className="text-2xl font-bold">{value}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-border bg-card p-6">
            <h2 className="mb-4 font-semibold">Activity</h2>
            <ActivityHeatmap progress={progress} />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="font-semibold">Most practiced topics</h2>
              {topicProgress.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Solved problems will appear by topic here.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {topicProgress.map(({ slug, name, solved, total }) => (
                    <li key={slug}>
                      <div className="mb-1.5 flex justify-between gap-2 text-sm">
                        <Link
                          className="font-medium hover:text-primary"
                          to="/topics/$slug"
                          params={{ slug }}
                        >
                          {name}
                        </Link>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {solved} / {total}
                        </span>
                      </div>
                      <ProgressBar label={`${name} solved`} value={(solved / total) * 100} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Recently solved</h2>
                <Link
                  to="/progress"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  All progress <ArrowRight className="size-3" />
                </Link>
              </div>
              {recent.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Your latest solves will appear here.
                </p>
              ) : (
                <ul className="mt-2 divide-y">
                  {recent.map((id) => {
                    const problem = getProblem(id);
                    if (!problem) return null;
                    return (
                      <li
                        key={id}
                        className="flex items-center justify-between gap-2 py-2.5 text-sm"
                      >
                        <a
                          href={problem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 font-medium [overflow-wrap:anywhere] hover:text-primary"
                        >
                          {problem.title}
                        </a>
                        <DifficultyBadge difficulty={problem.difficulty} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : (
        <p
          role="status"
          className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground"
        >
          Waiting for your learning progress.
        </p>
      )}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>Update your display name and bio.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="displayName" className="text-sm font-medium">
                Display name
              </label>
              <input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={50}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bio" className="text-sm font-medium">
                Bio
              </label>
              <textarea
                id="bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={300}
                rows={4}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
              <p className="text-xs text-muted-foreground">{bio.length}/300</p>
            </div>

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
