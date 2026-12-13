import { z } from "zod";
import { CARD_STATS_REFRESH_MS, handleFor, type Account, type Platform } from "./studio-card";

const count = z.coerce.number().int().min(0).max(999999999);
const metric = (v: unknown) =>
  count.parse(typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v)) ? v : undefined);
type StatsResult = { stats: Account | null; stale: boolean };
const cache = new Map<string, StatsResult & { expiresAt: number }>();
const pending = new Map<string, Promise<StatsResult>>();

export async function importStats(site: Platform, handle: string): Promise<Account> {
  const result = await readCardStats(site, handle);
  if (!result.stats || result.stale) throw Error("Unavailable");
  return result.stats;
}

export async function readCardStats(site: Platform, handle: string): Promise<StatsResult> {
  if (!handle || handle !== handleFor(site, handle)) throw Error("Invalid handle");
  const key = site + ":" + handle;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { stats: cached.stats, stale: cached.stale };
  const request = pending.get(key);
  if (request) return request;
  if (pending.size >= 30) return { stats: cached?.stats ?? null, stale: true };

  const refresh = lookup(site, handle)
    .then(
      (stats) => ({ stats, stale: false }),
      () => ({ stats: cached?.stats ?? null, stale: true }),
    )
    .then((result) => {
      if (!cache.has(key) && cache.size >= 300) cache.delete(cache.keys().next().value!);
      cache.set(key, {
        ...result,
        expiresAt: Date.now() + (result.stale ? 60_000 : CARD_STATS_REFRESH_MS),
      });
      return result;
    })
    .finally(() => pending.delete(key));
  pending.set(key, refresh);
  return refresh;
}

async function lookup(site: Platform, handle: string): Promise<Account> {
  const signal = AbortSignal.timeout(8000);
  async function read(url: string, body?: object) {
    const response = await fetch(url, {
      signal,
      redirect: "error",
      headers: {
        Accept: "application/json",
        "User-Agent": "DSAStudio/1.0",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw Error("Unavailable");
    return response.json();
  }
  const base = { site, handle, stars: null };
  switch (site) {
    case "GitHub": {
      const url = "https://api.github.com/users/" + handle;
      const profile = await read(url);
      const value = metric(profile.public_repos);
      let stars = 0;
      const pages = Math.ceil(value / 100);
      // Avoid exhausting the shared public API quota for very large profiles.
      if (pages > 10) return { ...base, value, followers: metric(profile.followers) };
      for (let page = 1; page <= pages; page++) {
        const repos = await read(url + "/repos?type=owner&per_page=100&page=" + page);
        for (const repo of repos) stars += metric(repo.stargazers_count);
      }
      return { ...base, value, stars, followers: metric(profile.followers) };
    }
    case "LeetCode": {
      const response = await read("https://leetcode.com/graphql/", {
        query: `query Card($username: String!) {
            matchedUser(username: $username) {
              submitStatsGlobal { acSubmissionNum { difficulty count } }
            }
            userContestRanking(username: $username) { badge { name } }
            userContestRankingHistory(username: $username) { attended rating }
          }`,
        variables: { username: handle },
      });
      const rows = z
        .array(z.object({ difficulty: z.string(), count: z.number() }))
        .parse(response.data.matchedUser.submitStatsGlobal.acSubmissionNum);
      const history = response.data.userContestRankingHistory;
      const ratings = Array.isArray(history)
        ? history.flatMap((entry) =>
            entry?.attended === true && Number.isFinite(entry.rating) && entry.rating > 0
              ? [entry.rating as number]
              : [],
          )
        : [];
      const badge = response.data.userContestRanking?.badge?.name;
      const solved = (level: string) => metric(rows.find((row) => row.difficulty === level)?.count);
      return {
        ...base,
        value: solved("All"),
        ...(ratings.length ? { peak: Math.round(Math.max(...ratings)) } : {}),
        ...(badge === "Knight" || badge === "Guardian" ? { badge } : {}),
        difficulty: { easy: solved("Easy"), medium: solved("Medium"), hard: solved("Hard") },
      };
    }
    case "CodeChef": {
      const data = await read("https://codechef-api.vercel.app/handle/" + handle);
      if (!data.success) throw Error("Unavailable");
      return { ...base, value: metric(data.currentRating), peak: metric(data.highestRating) };
    }
    case "Codeforces": {
      const [user] = (await read("https://codeforces.com/api/user.info?handles=" + handle)).result;
      return { ...base, value: metric(user.rating), peak: metric(user.maxRating) };
    }
    case "AtCoder": {
      const contests = z
        .array(z.object({ IsRated: z.boolean(), NewRating: z.number() }))
        .parse(await read("https://atcoder.jp/users/" + handle + "/history/json"))
        .filter((x) => x.IsRated);
      return {
        ...base,
        value: metric(contests.at(-1)?.NewRating),
        peak: metric(Math.max(...contests.map((x) => x.NewRating))),
      };
    }
    case "HackerRank": {
      const result = await read("https://www.hackerrank.com/rest/hackers/" + handle + "/badges");
      if (!result.status || !Array.isArray(result.models)) throw Error("Unavailable");
      return { ...base, value: result.models.length };
    }
    case "GeeksforGeeks": {
      const result = await read(
        "https://authapi.geeksforgeeks.org/api-get/user-profile-info/?handle=" +
          handle +
          "&article_count=false&redirect=true",
      );
      return { ...base, value: metric(result.data.total_problems_solved) };
    }
  }
}
