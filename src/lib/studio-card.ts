import { z } from "zod";

export const platforms = {
  GitHub: ["https://github.com/", "repos", "stars"],
  LeetCode: ["https://leetcode.com/u/", "solved"],
  CodeChef: ["https://www.codechef.com/users/", "rating"],
  Codeforces: ["https://codeforces.com/profile/", "rating"],
  AtCoder: ["https://atcoder.jp/users/", "rating"],
  HackerRank: ["https://www.hackerrank.com/profile/", "badges"],
  GeeksforGeeks: ["https://www.geeksforgeeks.org/profile/", "solved"],
} as const;
export type Platform = keyof typeof platforms;
export const names = Object.keys(platforms) as Platform[];
const profilePathUsername = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
export function profilePathFor(username: string | null | undefined, id: string) {
  return username && profilePathUsername.test(username) && !z.uuid().safeParse(username).success
    ? username
    : id;
}
export function isProfilePathSegment(value: string) {
  return profilePathUsername.test(value);
}
export const palettes = {
  Studio: ["#061d17", "#114332", "#ffbf72"],
  Lagoon: ["#072d35", "#12354a", "#75f2d2"],
  Orchid: ["#28173f", "#35285a", "#ebb5ff"],
  Ember: ["#38191e", "#492f27", "#ffc68e"],
  Glacier: ["#0a1a39", "#213964", "#95dfff"],
};
export function handleFor(site: Platform, value: string) {
  const prefix = platforms[site][0];
  const raw = value.trim().replace(/\/$/, "");
  const handle = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw.replace(/^@/, "");
  return /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,59}$/.test(handle) ? handle : "";
}
const count = z.number().int().min(0).max(999999999);
export const cardSchema = z.object({
  name: z.string().trim().min(1).max(50),
  tagline: z.string().trim().max(100),
  photo: z
    .string()
    .max(130000)
    .regex(/^(?:data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*)?$/),
  palette: z.enum(["Studio", "Lagoon", "Orchid", "Ember", "Glacier"]),
  links: z
    .array(
      z.object({
        site: z.enum(names),
        handle: z.string().regex(/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,59}$/),
        value: count.nullable(),
        stars: count.nullable(),
        followers: count.optional(),
        peak: count.optional(),
        badge: z.enum(["Knight", "Guardian"]).optional(),
        difficulty: z.object({ easy: count, medium: count, hard: count }).optional(),
      }),
    )
    .max(names.length),
  stats: z.object({
    solved: count,
    total: count,
    currentStreak: count,
    longestStreak: count,
    activeDays: count,
  }),
});
export type Card = z.infer<typeof cardSchema>;
export type Account = Card["links"][number];
