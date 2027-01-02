import type { ReactNode } from "react";
import { CalendarDays, CheckCircle2, Flame, Trophy } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { Card } from "@/lib/studio-card";
import { ActivityHeatmap } from "./ActivityHeatmap";

export function ProfileHeading({
  name,
  username,
  avatarUrl,
  createdAt,
  bio,
  action,
  summary,
  children,
}: {
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  createdAt?: string | null;
  bio?: string | null;
  action?: ReactNode;
  /** Compact learning summary shown beside the identity on wide screens and below it on phones. */
  summary?: ReactNode;
  children?: ReactNode;
}) {
  const joinDate = createdAt
    ? new Date(createdAt).toLocaleDateString("en", {
        timeZone: "UTC",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  return (
    <section className="@container rounded-2xl border border-primary/20 bg-linear-to-br from-primary/10 via-card to-card p-4 sm:p-6">
      <div className="grid gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] @4xl:items-center">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar className="size-16 shrink-0 ring-2 ring-primary/25 sm:size-20">
              <AvatarImage src={avatarUrl ?? undefined} alt={name} />
              <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold [overflow-wrap:anywhere]">{name}</h1>
              {username && (
                <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  @{username}
                </p>
              )}
              {joinDate && <p className="text-xs text-muted-foreground">Joined {joinDate}</p>}
            </div>
          </div>
          {bio && (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
              {bio}
            </p>
          )}
          {action && <div className="mt-4">{action}</div>}
          {children}
        </div>
        {summary}
      </div>
    </section>
  );
}

function days(count: number) {
  return `${count} ${count === 1 ? "day" : "days"}`;
}

/** Solved count, streaks and active days as a compact grid for the top of the profile. */
export function ProfileLearning({ stats }: { stats: Card["stats"] }) {
  const statCards = [
    {
      label: "Solved",
      value: (
        <>
          <span>{stats.solved}</span>
          <span className="ml-1 text-sm font-normal text-muted-foreground">/ {stats.total}</span>
        </>
      ),
      icon: CheckCircle2,
    },
    { label: "Current streak", value: days(stats.currentStreak), icon: Flame },
    { label: "Longest streak", value: days(stats.longestStreak), icon: Trophy },
    { label: "Active days", value: stats.activeDays, icon: CalendarDays },
  ];

  return (
    <section aria-label="Learning stats" className="@container min-w-0">
      <dl className="grid grid-cols-2 gap-2 @xl:grid-cols-4 @4xl:gap-3">
        {statCards.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex min-w-0 flex-col rounded-xl border border-border bg-card/80 px-3 py-2.5"
          >
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
              {label}
            </dt>
            {/* The value reads first visually; the term stays first for screen readers. */}
            <dd className="order-first text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProfileActivity({ activity }: { activity?: Record<string, number> }) {
  return (
    <section
      aria-labelledby="profile-activity-heading"
      className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-6"
    >
      <h2 id="profile-activity-heading" className="mb-3 text-lg font-semibold">
        Activity
      </h2>
      {activity ? (
        <ActivityHeatmap activity={activity} />
      ) : (
        <p className="text-sm text-muted-foreground">Daily activity is temporarily unavailable.</p>
      )}
    </section>
  );
}
