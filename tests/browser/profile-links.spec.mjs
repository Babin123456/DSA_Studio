import { expect, test } from "@playwright/test";

test("legacy card links resolve to the matching public profile for guests", async ({ page }) => {
  const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
  const response = await page.goto("/u/" + profileId);
  await expect(page).toHaveURL(new RegExp("/profile/" + profileId + "$"));
  expect(response.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("link", { name: "Edit profile" })).toHaveCount(0);
});

test("a public profile shows the card and learning stats with a visitor follow action", async ({
  page,
}) => {
  const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
  await page.route(/\/rest\/v1\/rpc\/read_profile_page(?:\?|$)/, async (route) => {
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        profile_id: profileId,
        username: "sample-user",
        display_name: "Sample User",
        avatar_url: null,
        created_at: "2025-03-05T00:00:00Z",
        solved: 24,
        active_days: 8,
        current_streak: 2,
        longest_streak: 5,
        followers: 1,
        following: false,
        mine: false,
        activity: { [new Date().toISOString().slice(0, 10)]: 2 },
        saved_at: null,
        snapshot: {
          name: "Sample User",
          tagline: "",
          palette: "Studio",
          photo: "",
          links: [
            {
              site: "LeetCode",
              handle: "sample-user",
              value: 12,
              stars: null,
              difficulty: { easy: 4, medium: 6, hard: 2 },
            },
          ],
          stats: { solved: 24, total: 100, currentStreak: 2, longestStreak: 5, activeDays: 8 },
        },
      },
    });
  });
  await page.goto("/profile/sample-user", { waitUntil: "domcontentloaded" });
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Sample User", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Activity" })).toBeVisible();
  await expect(main.getByRole("region", { name: "Learning stats" }).getByText("24")).toBeVisible();
  await expect(
    main.getByRole("list", { name: "Platform stats" }).getByText("LeetCode"),
  ).toBeVisible();
  await expect(main.getByText("LeetCode difficulty breakdown")).toHaveCount(0);
  await expect(main.getByText(/customize|edit profile/i)).toHaveCount(0);
  const follow = main.getByRole("link", { name: "Follow", exact: true });
  await expect(follow).toBeVisible();
  await follow.click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/profile/sample-user");
});
