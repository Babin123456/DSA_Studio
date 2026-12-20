import { expect, test } from "@playwright/test";

test("legacy card links resolve to the matching public profile for guests", async ({ page }) => {
  const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
  const response = await page.goto("/u/" + profileId);
  await expect(page).toHaveURL(new RegExp("/profile/" + profileId + "$"));
  expect(response.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("link", { name: "Edit profile" })).toHaveCount(0);
});

for (const legacy of [false, true]) {
  test(`a guest can see the published card and stats with the ${legacy ? "legacy" : "current"} API`, async ({
    page,
  }) => {
    const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
    const connectionId = "20cb5414-4bc2-41f8-9b19-2a126b440045";
    await page.route(/\/rpc\/resolve_public_profile_route(?:\?|$)/, (route) =>
      route.fulfill({
        status: legacy ? 404 : 200,
        headers: { "access-control-allow-origin": "*" },
        json: legacy
          ? { code: "PGRST202" }
          : { profile_id: profileId, public_handle: "sample-user" },
      }),
    );
    if (legacy) {
      await page.route(/\/rest\/v1\/rpc\/read_profile_page(?:\?|$)/, (route) =>
        route.fulfill({
          status: 404,
          headers: { "access-control-allow-origin": "*" },
          json: { code: "PGRST202" },
        }),
      );
    } else {
      await page.route(/\/rpc\/count_public_profile_following(?:\?|$)/, (route) =>
        route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: 1 }),
      );
      await page.route(/\/rpc\/read_public_profile_connections(?:\?|$)/, (route) => {
        const following = route.request().postDataJSON().direction === "following";
        return route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: [
            {
              profile_id: connectionId,
              display_name: following ? "Followed User" : "Follower User",
              username: following ? "followed-user" : "follower-user",
            },
          ],
        });
      });
    }
    const profileRpc = legacy ? "read_public_profile_by_identifier" : "read_profile_page";
    await page.route(new RegExp(`/rest/v1/rpc/${profileRpc}(?:\\?|$)`), async (route) => {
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
          ...(legacy
            ? { card_slug: "2dcf85ca-253b-40d2-b788-8bdb5d7ec5da" }
            : { activity: { [new Date().toISOString().slice(0, 10)]: 2 } }),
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
            stats: { solved: 2, total: 100, currentStreak: 0, longestStreak: 1, activeDays: 1 },
          },
        },
      });
    });
    await page.goto("/profile/" + (legacy ? profileId : "old-sample-user"), {
      waitUntil: "domcontentloaded",
    });
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Sample User", level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/profile\/sample-user$/);
    const activity = main.getByRole("region", { name: "Activity", exact: true });
    await expect(activity).toBeVisible();
    await expect(activity.getByText("Daily activity is temporarily unavailable.")).toHaveCount(
      legacy ? 1 : 0,
    );
    if (!legacy)
      await expect(activity.getByText(/2 problems solved in the last 52 weeks/)).toBeVisible();
    await expect(
      main.getByRole("region", { name: "Learning stats" }).getByText("24"),
    ).toBeVisible();
    await expect(
      main.getByRole("list", { name: "Platform stats" }).getByText("LeetCode"),
    ).toBeVisible();
    await expect(main.getByText("LeetCode difficulty breakdown")).toHaveCount(0);
    await expect(main.getByText(/customize|edit profile/i)).toHaveCount(0);
    await page.getByRole("button", { name: "Flip to Studio stats", exact: true }).click();
    await expect(
      main.getByRole("article", { name: "Studio progress" }).getByText("24", { exact: true }),
    ).toBeVisible();
    if (!legacy) {
      const following = main.getByRole("button", { name: "1 following" });
      await following.click();
      const dialog = page.getByRole("dialog", { name: "Sample User’s connections" });
      await expect(dialog.getByRole("link", { name: /@followed-user/ })).toHaveAttribute(
        "href",
        "/profile/" + connectionId,
      );
      await dialog.getByRole("tab", { name: "Followers", exact: true }).click();
      await expect(dialog.getByRole("link", { name: /@follower-user/ })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(following).toBeFocused();
      await main.getByRole("button", { name: "1 follower", exact: true }).click();
      await expect(dialog.getByRole("tab", { name: "Followers", exact: true })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
    const follow = main.getByRole("link", { name: "Follow", exact: true });
    await expect(follow).toBeVisible();
    await follow.click();
    await expect(page).toHaveURL(/\/login\?/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/profile/sample-user");
  });
}
