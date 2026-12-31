import { expect, test } from "@playwright/test";

test("reopens the problem library offline and keeps changes across reloads", async ({
  context,
  page,
}) => {
  test.setTimeout(90_000);
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 30_000,
    })
    .toBe(true);

  await context.setOffline(true);
  await page.goto("/problems");
  await expect(page.getByText("You’re offline.", { exact: false })).toBeVisible();

  const bookmark = page.getByRole("button", { name: /^Bookmark / }).first();
  await expect(bookmark).toHaveAttribute("aria-pressed", "false");
  const bookmarkName = await bookmark.getAttribute("aria-label");
  await bookmark.click();
  const savedBookmark = page.getByRole("button", { name: bookmarkName, exact: true });
  await expect(savedBookmark).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(savedBookmark).toHaveAttribute("aria-pressed", "true");

  await context.setOffline(false);
  await expect(page.getByText("You’re offline.", { exact: false })).toHaveCount(0);
});
