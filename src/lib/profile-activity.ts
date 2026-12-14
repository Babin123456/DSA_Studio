const UTC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface HeatmapCell {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  weekday: number;
}

export interface SanitizedPublicProfile {
  profile_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  activity: Record<string, number>;
  solved: number;
  active_days: number;
  current_streak: number;
  longest_streak: number;
  followers: number;
  following: boolean;
  mine: boolean;
}

/**
 * Normalizes an activity map to valid UTC YYYY-MM-DD keys with non-negative integer counts.
 */
export function normalizeUtcActivityMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const normalized: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!UTC_DATE_RE.test(key)) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    normalized[key] = Math.floor(value);
  }
  return normalized;
}

/**
 * Maps a daily activity count to a 0-4 intensity level for heatmap rendering.
 */
export function getActivityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

/**
 * Builds a UTC-aligned heatmap grid ending on the UTC date of `referenceDate`.
 * Ensures signed-out visitors and profile owners see identical UTC date placement.
 */
export function buildUtcHeatmapGrid(
  activity: Record<string, number>,
  referenceDate: Date = new Date(),
  weeks = 52,
): HeatmapCell[][] {
  const safeWeeks = Math.max(1, Math.min(53, Math.floor(weeks)));
  const endUtc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
    ),
  );
  const endWeekday = endUtc.getUTCDay();
  const totalDays = (safeWeeks - 1) * 7 + (endWeekday + 1);
  const startUtc = new Date(endUtc.getTime() - (totalDays - 1) * 86_400_000);

  const columns: HeatmapCell[][] = [];
  let currentColumn: HeatmapCell[] = [];

  for (let i = 0; i < totalDays; i++) {
    const day = new Date(startUtc.getTime() + i * 86_400_000);
    const isoDate = day.toISOString().slice(0, 10);
    const count = activity[isoDate] ?? 0;
    const weekday = day.getUTCDay();

    currentColumn.push({
      date: isoDate,
      count,
      level: getActivityLevel(count),
      weekday,
    });

    if (weekday === 6 || i === totalDays - 1) {
      columns.push(currentColumn);
      currentColumn = [];
    }
  }

  return columns;
}

/**
 * Strips any private fields (notes, bookmarks, individual problem progress)
 * from a public profile RPC response, retaining only aggregate counts.
 */
export function sanitizePublicProfilePayload(raw: unknown): SanitizedPublicProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const row = raw as Record<string, unknown>;
  if (typeof row.profile_id !== "string" || !row.profile_id) {
    return null;
  }

  const toNonNegInt = (val: unknown): number =>
    typeof val === "number" && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;

  return {
    profile_id: row.profile_id,
    username: typeof row.username === "string" ? row.username : null,
    display_name: typeof row.display_name === "string" ? row.display_name : null,
    avatar_url: typeof row.avatar_url === "string" ? row.avatar_url : null,
    activity: normalizeUtcActivityMap(row.activity),
    solved: toNonNegInt(row.solved),
    active_days: toNonNegInt(row.active_days),
    current_streak: toNonNegInt(row.current_streak),
    longest_streak: toNonNegInt(row.longest_streak),
    followers: toNonNegInt(row.followers),
    following: Boolean(row.following),
    mine: Boolean(row.mine),
  };
}
