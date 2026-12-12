import { expect, test } from "@playwright/test";

test("legacy card links resolve to the matching public profile for guests", async ({ page }) => {
  const profileId = "36d0399d-36cc-4bcf-99d2-d847ddb119cb";
  const response = await page.goto("/u/" + profileId);
  await expect(page).toHaveURL(new RegExp("/profile/" + profileId + "$"));
  expect(response.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("link", { name: "Edit profile" })).toHaveCount(0);
});
