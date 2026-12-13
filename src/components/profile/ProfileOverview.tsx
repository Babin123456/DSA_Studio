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
  children,
}: {
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  createdAt?: string | null;
  bio?: string | null;
  action?: ReactNode;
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
    <section className="rounded-2xl border border-primary/20 bg-linear-to-br from-primary/10 via-card to-card p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="size-16 shrink-0 ring-2 ring-primary/25 sm:size-20">
            <AvatarImage src={avatarUrl ?? undefined} alt={name} />
            <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold [overflow-wrap:anywhere]">{name}</h1>
            {username && (
              <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">@{username}</p>
            )}
            {joinDate && <p className="text-xs text-muted-foreground">Joined {joinDate}</p>}
          </div>
        </div>
        {action}
      </div>
      {bio && (
        <p className="mt-4 max-w-2xl text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
          {bio}
        </p>
      )}
      {children}
    </section>
  );
}

export function ProfileLearning({
  stats,
  activity,
}: {
  stats: Card["stats"];
  activity?: Record<string, number>;
}) {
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

  return (
    <>
      <section aria-label="Learning stats" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-2xl border border-border bg-card p-3 sm:p-5">
            <Icon className="mb-3 size-5 text-primary" />
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </section>

      <section
        aria-label="Activity"
        className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-6"
      >
        <h2 className="mb-4 font-semibold">Activity</h2>
        {activity ? (
          <ActivityHeatmap activity={activity} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Daily activity is temporarily unavailable.
          </p>
        )}
      </section>
    </>
  );
}
