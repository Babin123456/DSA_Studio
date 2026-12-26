import { expect, test } from "@playwright/test";

test("community application and leaderboard are available only from their routes", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Leaderboard", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /apply as an ambassador/i })).toHaveCount(0);

  const referral = "1e58357a-3901-4a83-979d-4eabd8938194";
  await page.goto(`/apply?ref=${referral}`);
  await expect(page.getByRole("heading", { name: "Join the DSA Studio community" })).toBeVisible();
  await page.getByRole("link", { name: /^Contributor/ }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("role") === "contributor" && url.searchParams.get("ref") === referral,
  );
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();

  await page.getByRole("link", { name: "Leaderboard", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Already contributed?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Leaderboard role" })).toHaveCount(0);
});
