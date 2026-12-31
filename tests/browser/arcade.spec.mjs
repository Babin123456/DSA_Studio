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
  const score = dialog.locator(".arcade-score");
  await expect(score).toBeVisible();
  await expect(score).toContainText("Popped");
  await expect(canvas).toHaveAccessibleDescription(/Bubble Bloom\. 0 popped/);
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
    await expect(score).toBeVisible();
    await expect(score).toContainText(unit);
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

test("Bubble Bloom respects motion, volume and arcade mute across rounds", async ({ page }) => {
  test.slow();
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.bloomContexts = [];
    window.AudioContext = class extends AudioContext {
      constructor(...args) {
        super(...args);
        window.bloomContexts.push(this);
      }
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Bubble Bloom/ }).click();
  const canvas = dialog.locator("canvas");
  const start = dialog.getByRole("button", { name: "Start game" });
  await expect(start).toBeFocused();
  await start.press("Enter");
  const calm = dialog.getByRole("button", { name: "Calm mode" });
  const sound = dialog.getByRole("button", { name: "Game sound" });
  const volume = dialog.getByRole("slider", { name: "Volume" });
  await expect(calm).toHaveAttribute("aria-pressed", "true");
  await expect(canvas).toBeFocused();
  const cue = dialog.locator(".bloom-pop");
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
  await page.keyboard.press("Space");
  await expect(dialog.locator(".arcade-score b")).toHaveText("1");
  await expect(dialog.locator('.arcade-stage p[aria-live="polite"]')).toContainText("1 popped");
  await expect(canvas).toHaveAccessibleDescription(/1 popped/);
  await expect(canvas).toHaveCSS("outline-style", "solid");
  await page.clock.fastForward(300);
  await expect(cue).toHaveCSS("opacity", "1");
  await page.clock.fastForward(400);
  await expect(cue).toHaveCount(0);
  await page.clock.resume();
  await dialog.getByRole("button", { name: "Pause game" }).click();
  await dialog.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(dialog.locator(".arcade-score b")).toHaveText("1");
  await expect(cue).toHaveCount(0);
  await calm.click();
  await expect(calm).toHaveAttribute("aria-pressed", "false");
  await volume.press("Home");
  await volume.press("ArrowRight");
  await expect(volume).toHaveValue("1");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await canvas.press("Space");
  await expect(dialog.locator(".arcade-score b")).toHaveText("2");
  await expect.poll(() => page.evaluate(() => window.bloomContexts.length)).toBe(0);
  await dialog.getByRole("button", { name: "Restart" }).click();
  await expect(start).toBeFocused();
  await start.press("Enter");
  await expect(dialog.locator(".arcade-score b")).toHaveText("0");
  await expect(volume).toHaveValue("1");
  await sound.click();
  await canvas.press("Space");
  await expect.poll(() => page.evaluate(() => window.bloomContexts[0]?.state)).toBe("running");
  await dialog.getByRole("button", { name: "All games" }).click();
  await expect.poll(() => page.evaluate(() => window.bloomContexts[0]?.state)).toBe("closed");
});
