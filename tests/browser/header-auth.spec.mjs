import { expect, test } from "@playwright/test";

test("guests can log in or sign up from the top right and return to the current page", async ({
  page,
}) => {
  await page.goto("/pricing");
  const banner = page.getByRole("banner");
  const entry = banner.getByRole("link", { name: "Log in / Sign up" });
  await expect(entry).toBeInViewport();
  const header = await banner.boundingBox();
  const button = await entry.boundingBox();
  expect(header.x + header.width - button.x - button.width).toBeLessThan(18);
  expect(button.y - header.y).toBeLessThan(20);
  await entry.click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/pricing");
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
});

test("the mobile header keeps a long filter and all controls inside the viewport", async ({
  page,
  viewport,
}) => {
  test.skip(viewport.width >= 640);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const banner = page.getByRole("banner");
  await expect(
    banner.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
  ).toBeVisible();
  await banner.getByRole("button", { name: "Search workspace" }).click();
  const query = "long-search-filter".repeat(5);
  await page.getByPlaceholder("Search problems and topics").fill(query);
  await page.getByText("Filter this page", { exact: true }).click();
  await expect(banner.getByRole("button", { name: /Clear Dashboard filter/ })).toBeInViewport();
  await expect(banner.getByRole("button", { name: "Toggle sidebar" })).toBeInViewport();
  await expect(banner.getByRole("link", { name: "Log in / Sign up" })).toBeInViewport();
  expect(await banner.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await banner.evaluate((element) => element.clientWidth),
  );
});
