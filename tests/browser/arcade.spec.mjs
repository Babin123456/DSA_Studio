import { expect, test } from "@playwright/test";

test("play and leave the arcade without losing the workspace", async ({ page }) => {
  // Software WebGL in CI can take several seconds per scene.
  test.slow();
  await page.goto("/");
  const open = page.getByRole("button", { name: "Mini games", exact: true });
  await expect(page.getByText("Need a break?")).toHaveCount(0);
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Mini games" })).toBeVisible();
  await dialog.getByRole("button", { name: /Bubble Bloom/ }).click();
  const canvas = dialog.locator("canvas");
  await expect(dialog.getByText("Popped")).toBeVisible();
  await canvas.press("Space");
  await expect(dialog.locator(".arcade-score b")).toHaveText("1");
  await dialog.getByRole("button", { name: "Pause game" }).click();
  await expect(dialog.getByText("Paused")).toBeVisible();
  await dialog.getByRole("button", { name: "Resume", exact: true }).click();
  await dialog.getByRole("button", { name: "Restart" }).click();
  await expect(dialog.locator(".arcade-score b")).toHaveText("0");
  for (const [name, unit] of [
    [/Sky Stack/, "Floors"],
    [/Neon Rush/, "Score"],
  ]) {
    await dialog.getByRole("button", { name: "All games" }).click();
    await dialog.getByRole("button", { name }).click();
    await expect(dialog.getByText(unit)).toBeVisible();
    await expect(canvas).toBeInViewport();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
});

test("the corner reminder opens the same picker and stays dismissed", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "dsa-studio:break-time";
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, String(30 * 60_000));
  });
  await page.goto("/");
  const reminder = page.getByRole("complementary", { name: "Break reminder" });
  await expect(reminder.getByText("Need a break?")).toBeVisible({ timeout: 30000 });
  await reminder.getByRole("button", { name: "Try mini games" }).click();
  await expect(page.getByRole("dialog", { name: "Mini games" })).toBeVisible();
  await page.getByRole("button", { name: "Close mini games" }).click();
  await expect(reminder).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("dsa-studio:break-time"))).toBe("done");
});
