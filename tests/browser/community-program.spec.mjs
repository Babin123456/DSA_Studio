import { expect, test } from "@playwright/test";

test("the footer offers a quiet entry into the community program", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Leaderboard", exact: true })).toHaveCount(0);
  const applicationLink = page.getByRole("link", { name: "Join the community", exact: true });
  await expect(applicationLink).toHaveCount(1);
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "Join the community" }),
  ).toBeVisible();
  await applicationLink.click();
  await expect(page.getByRole("heading", { name: "Ambassador application" })).toBeVisible();

  const referral = "1e58357a-3901-4a83-979d-4eabd8938194";
  await page.goto(`/apply?ref=${referral}`);
  await expect(page.getByRole("heading", { name: "Join the DSA Studio community" })).toBeVisible();
  await page.getByRole("link", { name: /^Contributor/ }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("role") === "contributor" && url.searchParams.get("ref") === referral,
  );
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contributor application" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Support" })).toHaveAttribute("href", "/help");
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeInViewport();

  await page.getByRole("link", { name: "Leaderboard", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Community rankings", level: 2, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Leaderboard role" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toHaveCount(0);
});
