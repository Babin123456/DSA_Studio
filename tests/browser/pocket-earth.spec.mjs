import { expect, test } from "@playwright/test";

test("spin, zoom and harvest on a persistent Earth", async ({ page }) => {
  test.slow();
  await page.goto("/");
  const picker = page.getByRole("button", { name: "Mini games", exact: true });
  const game = page.getByRole("button", { name: /Pocket Earth/ });
  await picker.click();
  await game.click();
  const field = page.locator(".farm-panel");
  await expect(field.getByText("Congo Grove")).toBeVisible({ timeout: 30000 });
  const canvas = page.locator(".arcade-stage canvas");
  await expect(canvas).toBeInViewport();
  const size = await canvas.boundingBox();
  expect(size.height).toBeGreaterThan(150);
  expect(size.width).toBeGreaterThan(200);
  await page.getByRole("button", { name: "Explore region" }).click();
  await page.getByRole("button", { name: "Night view" }).click();
  await expect(page.getByRole("button", { name: "Day view" })).toBeVisible();
  await expect(page.getByRole("button", { name: "View globe" })).toBeVisible();
  const center = { x: size.x + size.width * 0.5, y: size.y + size.height * 0.5 };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x - 80, center.y + 20, { steps: 3 });
  await page.mouse.up();
  await page.getByRole("button", { name: "View globe" }).click();
  await expect(page.getByRole("button", { name: "Explore region" })).toBeVisible();
  await field.getByRole("button", { name: /^Farm/ }).click();
  await field.getByRole("button", { name: "Next region" }).click();
  await field.getByRole("button", { name: "Next region" }).click();
  await expect(field.getByText("Danube Vale")).toBeVisible();
  await field.getByRole("button", { name: /Pumpkins/ }).click();
  await field.getByRole("button", { name: "Plant pumpkins" }).click();
  await expect(field.getByRole("button", { name: /Growing pumpkins/ })).toBeDisabled();
  await page.getByRole("button", { name: "Close mini games" }).click();
  // Advance the saved clock by an hour with the arcade closed.
  await page.evaluate(() => {
    const key = "dsa-studio:pocket-earth:v1";
    const farm = JSON.parse(localStorage.getItem(key));
    farm.epoch -= 3600000;
    localStorage.setItem(key, JSON.stringify(farm));
  });
  await page.reload();
  await picker.click();
  await game.click();
  await expect(field.getByText("Congo Grove")).toBeVisible({ timeout: 30000 });
  await field.getByRole("button", { name: /^Farm/ }).click();
  await field.getByRole("button", { name: "Next region" }).click();
  await field.getByRole("button", { name: "Next region" }).click();
  await field.getByRole("button", { name: "Collect 240 & replant" }).click();
  await expect(page.locator(".farm-balance")).toContainText("240");
  await field.getByRole("button", { name: "Next region" }).click();
  await field.getByRole("button", { name: "Unlock for 30 coins" }).click();
  await expect(page.locator(".farm-balance")).toContainText("210");
  await expect(field.getByText("Ready to plant")).toBeVisible();
});

test("fund the first city upgrade entirely from an offline ferry", async ({ page }) => {
  test.slow();
  await page.goto("/");
  const open = async () => {
    await page.getByRole("button", { name: "Mini games", exact: true }).click();
    await page.getByRole("button", { name: /Pocket Earth/ }).click();
    const stage = page.getByRole("dialog").locator(".arcade-stage");
    const region = stage.locator(".farm-panel").getByText("Congo Grove", { exact: true });
    await expect(region).toBeVisible({ timeout: 30000 });
    await expect(stage.locator("canvas")).toHaveAccessibleDescription(/Pocket Earth.*Congo Grove/);
  };
  await open();
  await page.getByRole("button", { name: "Send ferry" }).click();
  await expect(page.getByRole("button", { name: "View globe" })).toBeVisible();
  await page.getByRole("button", { name: "Close mini games" }).click();
  await page.evaluate(() => {
    const key = "dsa-studio:pocket-earth:v1";
    const data = JSON.parse(localStorage.getItem(key));
    data.cities[0].departed -= 30000;
    localStorage.setItem(key, JSON.stringify(data));
  });
  await open();
  await page.getByRole("button", { name: "Collect 12 coins" }).click();
  await page.getByRole("button", { name: "Build for 12 coins" }).click();
  await expect(page.locator(".farm-balance")).toContainText("0 coins");
  await expect(page.getByText("Freight dock")).toBeVisible();
  await expect(page.getByText("+24 / trip")).toBeVisible();
  await page.getByRole("button", { name: "Next region" }).click();
  await expect(page.getByText("Wind park")).toBeVisible();
});
