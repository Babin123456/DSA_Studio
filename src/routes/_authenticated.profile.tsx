import { useRef, useState } from "react";
import { Link, createFileRoute, useHydrated, useRouter } from "@tanstack/react-router";
import { ArrowRight, BookOpen, Folders, Pencil } from "lucide-react";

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
import { ProfileHeading, ProfileLearning } from "@/components/profile/ProfileOverview";
import { getPrivateUser } from "@/lib/auth/auth.functions";
import { getProfile, updateProfile } from "@/lib/auth/profile.functions";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { ProgressBar } from "@/components/ProgressBar";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { ALL_PLACEMENTS, getProblem, TOPICS, UNIQUE_PROBLEM_IDS } from "@/data/problems";
import { getActivityStats, getDailySolveCounts } from "@/lib/profile-stats";

export const Route = createFileRoute("/_authenticated/profile")({
  validateSearch: (search): { edit?: boolean } => (search.edit === true ? { edit: true } : {}),
  loader: async () => {
    const [user, profile] = await Promise.all([getPrivateUser(), getProfile()]);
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
  const { edit } = Route.useSearch();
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
  const learningStats = {
    ...getActivityStats(progress),
    solved: solvedCount,
    total: UNIQUE_PROBLEM_IDS.length,
  };

  const name = profile?.displayName ?? user.name ?? user.username ?? "DSA Learner";

  const [open, setOpen] = useState(Boolean(edit));
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [publicHandle, setPublicHandle] = useState(profile?.publicHandle ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editSessionRef = useRef(0);

  function handleOpenChange(next: boolean) {
    if (next) {
      // Bump the session counter each time the modal opens so any in-flight
      // save from a previous session cannot close this new one.
      editSessionRef.current += 1;
      setDisplayName(profile?.displayName ?? "");
      setBio(profile?.bio ?? "");
      setPublicHandle(profile?.publicHandle ?? "");
      setError(null);
    } else if (edit) {
      void router.navigate({ to: "/profile", search: {}, replace: true });
    }
    setOpen(next);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const mySession = editSessionRef.current;
    setSaving(true);
    setError(null);

    try {
      const changedHandle = publicHandle.trim().toLowerCase();
      await updateProfile({
        data: {
          displayName,
          bio,
          publicHandle:
            profile?.canEditHandle && changedHandle !== (profile.publicHandle ?? "")
              ? changedHandle
              : undefined,
        },
      });
      await router.invalidate();
      // Only close the dialog if the user hasn't opened a newer edit session
      // while this save was in flight.
      if (editSessionRef.current === mySession) handleOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  }

  const publicSlug = profile?.urlSegment ?? user.id;
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
      <ProfileHeading
        name={name}
        username={profile?.publicHandle ?? profile?.username ?? user.username}
        avatarUrl={user.avatarUrl}
        createdAt={profile?.createdAt}
        bio={profile?.bio}
        action={
          <Button variant="outline" size="sm" onClick={() => handleOpenChange(true)}>
            <Pencil className="mr-2 size-4" />
            Edit profile
          </Button>
        }
      >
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
          <Button asChild size="sm" variant="outline">
            <Link to="/profile/$slug" params={{ slug: publicSlug }}>
              View public profile
            </Link>
          </Button>
        </div>
      </ProfileHeading>

      <CardStudio
        key={user.id}
        owner={user.id}
        publicSlug={publicSlug}
        onPublished={(slug) =>
          void router.navigate({
            to: "/profile/$slug",
            params: { slug },
          })
        }
        name={name}
        stats={showProgress ? learningStats : null}
      />
      {showProgress ? (
        <>
          <ProfileLearning stats={learningStats} activity={getDailySolveCounts(progress)} />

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
            <DialogDescription>Manage how your public profile appears.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {profile?.canEditHandle && (
              <div className="space-y-1">
                <label htmlFor="publicHandle" className="text-sm font-medium">
                  Public profile handle
                </label>
                <div className="flex items-center gap-1 rounded-md border border-border bg-background px-3">
                  <span aria-hidden="true" className="text-sm text-muted-foreground">
                    /profile/
                  </span>
                  <input
                    id="publicHandle"
                    value={publicHandle}
                    onChange={(event) => setPublicHandle(event.target.value)}
                    aria-describedby="publicHandle-help"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={60}
                    className="min-w-0 flex-1 bg-transparent py-2 text-sm"
                  />
                </div>
                <p id="publicHandle-help" className="text-xs text-muted-foreground">
                  Choose letters, numbers, dots, underscores or hyphens. Previous links still open
                  your profile.
                </p>
              </div>
            )}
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
