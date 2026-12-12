import { afterEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  cardSchema,
  handleFor,
  isProfilePathSegment,
  profilePathFor,
  type Card,
} from "@/lib/studio-card";
import { importStats } from "@/lib/studio-card.server";
import { ActivityHeatmap } from "@/components/profile/ActivityHeatmap";
import { ProfileCard, ShareCard } from "@/components/profile/ProfileCard";

const card: Card = {
  name: "Ada",
  photo: "",
  tagline: "Learning graphs",
  palette: "Lagoon",
  links: [{ site: "GitHub", handle: "ada", stars: 42, value: 5 }],
  stats: { solved: 30, total: 100, activeDays: 5, currentStreak: 3, longestStreak: 4 },
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("limits published fields and destinations", () => {
  expect(handleFor("LeetCode", "https://leetcode.com/u/ada/")).toBe("ada");
  expect(handleFor("CodeChef", "@ada")).toBe("ada");
  expect(handleFor("GitHub", "https://github.com/../other")).toBe("");
  expect(cardSchema.parse({ ...card, email: "private", notes: "draft" })).toEqual(card);
  expect(cardSchema.safeParse({ ...card, photo: "https://example.com/image" }).success).toBe(false);
  expect(
    cardSchema.safeParse({ ...card, links: [{ ...card.links[0], handle: "../private" }] }).success,
  ).toBe(false);
});
it("uses a safe provider username in profile URLs and falls back otherwise", () => {
  const id = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
  expect(profilePathFor("myuserid", id)).toBe("myuserid");
  expect(profilePathFor("bad/name", id)).toBe(id);
  expect(profilePathFor(id, "another-id")).toBe("another-id");
  expect(profilePathFor(null, id)).toBe(id);
  expect(isProfilePathSegment("myuserid")).toBe(true);
  expect(isProfilePathSegment("bad/name")).toBe(false);
});
it("flips between platform links and a practice snapshot", () => {
  render(<ProfileCard card={card} />);
  expect(screen.getByRole("link").getAttribute("href")).toBe("https://github.com/ada");
  fireEvent.click(screen.getByRole("button", { name: "Flip to Studio stats" }));
  expect(screen.getByLabelText("Coding profiles").hasAttribute("inert")).toBe(true);
  expect(screen.getByLabelText("Studio progress").hasAttribute("inert")).toBe(false);
  expect(screen.getByText("30")).toBeTruthy();
});
it("flips from either face and keeps the platform shortcut independent", () => {
  render(<ProfileCard card={{ ...card, palette: "Studio" }} />);
  const link = screen.getByRole("link", { name: "Open GitHub profile for ada" });
  link.addEventListener("click", (e) => e.preventDefault());
  fireEvent.click(link);
  const front = screen.getByLabelText("Coding profiles");
  expect(front.hasAttribute("inert")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Flip card to progress" }));
  expect(front.hasAttribute("inert")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Flip card to profiles" }));
  expect(front.hasAttribute("inert")).toBe(false);
});
it("keeps every platform row the same compact height with extra stats", () => {
  const links: Card["links"] = [
    { site: "GitHub", handle: "ada", stars: 42, value: 5, followers: 8 },
    {
      site: "LeetCode",
      handle: "ada",
      stars: null,
      value: 20,
      badge: "Knight",
      peak: 1500,
      difficulty: { easy: 4, medium: 10, hard: 6 },
    },
    { site: "Codeforces", handle: "ada", stars: null, value: 1200, peak: 1500 },
  ];
  render(<ProfileCard card={{ ...card, links }} />);

  const rows = screen
    .getByRole("list", { name: "Platform stats" })
    .querySelectorAll('[role="listitem"]');
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row.classList.contains("h-12")).toBe(true);
  const breakdown = screen.getByText("LeetCode difficulty breakdown").closest("details");
  expect(breakdown).toBeTruthy();
  expect(rows[1].querySelector("details")).toBeNull();
});
it("sums stars across repository pages and loads Codeforces rating", async () => {
  const fetch = vi.fn();
  for (const payload of [
    { public_repos: 101, followers: 11 },
    Array(100).fill({ stargazers_count: 1 }),
    [{ stargazers_count: 20 }],
    { result: [{ rating: 1410, maxRating: 1560 }] },
  ])
    fetch.mockResolvedValueOnce({ ok: true, json: async () => payload });
  vi.stubGlobal("fetch", fetch);
  expect(await importStats("GitHub", "ada")).toMatchObject({
    value: 101,
    stars: 120,
    followers: 11,
  });
  expect(await importStats("Codeforces", "ada")).toMatchObject({
    value: 1410,
    stars: null,
    peak: 1560,
  });
  await expect(importStats("GitHub", "bad/url")).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("maps public stats for the other five sites and renders difficulty totals", async () => {
  const fetch = vi.fn();
  for (const payload of [
    {
      data: {
        matchedUser: {
          submitStatsGlobal: {
            acSubmissionNum: ["All", "Easy", "Medium", "Hard"].map((difficulty, i) => ({
              difficulty,
              count: [20, 4, 10, 6][i],
            })),
          },
        },
      },
    },
    { success: true, currentRating: 1200, highestRating: 1500 },
    [
      { IsRated: true, NewRating: 1250 },
      { IsRated: true, NewRating: 1100 },
      { IsRated: false, NewRating: 0 },
    ],
    { status: true, models: [{}, {}] },
    { data: { total_problems_solved: "78" } },
  ])
    fetch.mockResolvedValueOnce({ ok: true, json: async () => payload });
  vi.stubGlobal("fetch", fetch);
  const leet = await importStats("LeetCode", "ada");
  expect(leet.value).toBe(20);
  expect(leet.peak).toBeUndefined();
  expect(leet.badge).toBeUndefined();
  render(<ProfileCard card={{ ...card, links: [leet] }} />);
  expect(screen.getByText("Medium 10")).toBeTruthy();
  expect(await importStats("CodeChef", "ada")).toMatchObject({ value: 1200, peak: 1500 });
  expect(await importStats("AtCoder", "ada")).toMatchObject({ value: 1100, peak: 1250 });
  expect((await importStats("HackerRank", "ada")).value).toBe(2);
  expect((await importStats("GeeksforGeeks", "ada")).value).toBe(78);
});

it("links each sharing service to the published card only", () => {
  const slug = "dae9a0af-16d4-4c4b-a92c-3eebaf0610a4";
  const url = new URL("/profile/" + slug, window.location.origin).href;
  render(<ShareCard slug={slug} />);
  for (const [name, host] of [
    ["LinkedIn", "www.linkedin.com"],
    ["X", "twitter.com"],
    ["WhatsApp", "wa.me"],
  ]) {
    const link = screen.getByRole("link", { name }) as HTMLAnchorElement;
    const target = new URL(link.href);
    expect(target.hostname).toBe(host);
    expect(target.searchParams.get(name === "WhatsApp" ? "text" : "url")).toContain(url);
    expect(link.rel).toContain("noreferrer");
  }
});

it.each(["Knight", "Guardian", null])(
  "uses attended contest peaks and the reported badge %s",
  async (badge) => {
    const data = {
      matchedUser: {
        submitStatsGlobal: {
          acSubmissionNum: ["All", "Easy", "Medium", "Hard"].map((difficulty) => ({
            difficulty,
            count: 0,
          })),
        },
      },
      userContestRanking: { badge: badge ? { name: badge } : null },
      userContestRankingHistory: [
        { attended: false, rating: 2800 },
        { attended: true, rating: 2150.9 },
        { attended: true, rating: 1920 },
      ],
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data }) }));
    const account = await importStats("LeetCode", "sample" + badge);
    const snapshot = cardSchema.parse({ ...card, links: [account] });
    render(<ProfileCard card={snapshot} />);
    expect(screen.getByLabelText("Peak rating 2151")).toBeTruthy();
    if (badge) expect(screen.getByText(badge)).toBeTruthy();
    else expect(screen.queryByText(/Knight|Guardian/)).toBeNull();
  },
);

it("separates months midweek and keeps each date on its weekday", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 3, 12));
  const solved = {
    completed: true,
    needsRevision: false,
    bookmarked: false,
    notes: "",
    lastRevisedAt: null,
  };
  const { container } = render(
    <ActivityHeatmap
      progress={{
        a: { ...solved, completedAt: "2025-12-31T12:00:00" },
        b: { ...solved, completedAt: "2026-01-01T12:00:00" },
      }}
    />,
  );
  const dec = screen.getByRole("group", { name: "Dec 2025" });
  const jan = screen.getByRole("group", { name: "Jan 2026" });
  expect(dec.nextElementSibling).toBe(jan);
  expect(dec.parentElement?.style.gap).toBe("10px");
  const wed = screen.getByTitle("1 solved on 2025-12-31");
  const thu = screen.getByTitle("1 solved on 2026-01-01");
  expect(dec.contains(wed) && jan.contains(thu)).toBe(true);
  expect(wed.style.gridRow).toBe("4");
  expect(thu.style.gridRow).toBe("5");
  expect(thu.style.gridColumn).toBe("1");
  expect(
    new Set(Array.from(container.querySelectorAll("[title]"), (node) => node.getAttribute("title")))
      .size,
  ).toBe(364);
  expect(screen.getByText("2")).toBeTruthy();
});
