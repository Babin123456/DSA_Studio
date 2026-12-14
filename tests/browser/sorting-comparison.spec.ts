import { expect, test, type Locator, type Page } from "@playwright/test";

function players(page: Page) {
  return {
    left: page.getByRole("region", { name: "Left sorting player" }),
    right: page.getByRole("region", { name: "Right sorting player" }),
  };
}

async function finish(player: Locator) {
  const timeline = player.getByRole("slider", { name: "Step timeline" });
  const last = Number(await timeline.getAttribute("max"));
  await timeline.fill(String(last));
  await expect(timeline).toHaveValue(String(last));
}

test("reuses the sorting counters and plays, pauses and replays each side independently", async ({
  page,
}) => {
  await page.goto("/visualizations");
  await page.getByRole("link", { name: "Compare sorting" }).click();
  const { left, right } = players(page);
  await page.getByLabel("Left algorithm").selectOption({ label: "Bubble Sort" });
  await page.getByLabel("Right algorithm").selectOption({ label: "Merge Sort" });
  await expect(left.getByRole("heading", { name: "Bubble Sort" })).toBeVisible();
  await expect(right.getByRole("heading", { name: "Merge Sort" })).toBeVisible();

  const leftTimeline = left.getByRole("slider", { name: "Step timeline" });
  const rightTimeline = right.getByRole("slider", { name: "Step timeline" });
  await left.getByRole("button", { name: "Play execution" }).click();
  await expect(leftTimeline).not.toHaveValue("0");
  await left.getByRole("button", { name: "Pause execution" }).click();
  await expect(left.getByRole("button", { name: "Play execution" })).toBeVisible();
  await expect(rightTimeline).toHaveValue("0");

  await page.getByLabel("Shared array").fill("1, 2, 3, 4");
  await page.getByRole("button", { name: "Apply to both" }).click();
  await expect(leftTimeline).toHaveValue("0");
  await expect(rightTimeline).toHaveValue("0");
  await expect(left.getByRole("img", { name: /^Array: 1, 2, 3, 4\./ })).toBeVisible();
  await expect(right.getByRole("img", { name: /^Array: 1, 2, 3, 4\./ })).toBeVisible();

  await finish(left);
  await expect(rightTimeline).toHaveValue("0");
  await finish(right);
  const leftCounters = left.locator('dl[aria-label="Algorithm work counters"] dd');
  const rightCounters = right.locator('dl[aria-label="Algorithm work counters"] dd');
  await expect(leftCounters.first()).not.toHaveText("0");
  await expect(leftCounters.last()).toHaveText("0");
  await expect(rightCounters.last()).not.toHaveText("0");

  const rightFinished = await rightTimeline.inputValue();
  await left.getByRole("button", { name: "Replay execution" }).click();
  await expect(left.getByRole("button", { name: "Pause execution" })).toBeVisible();
  await expect(rightTimeline).toHaveValue(rightFinished);
});

test("keeps both players on the same valid input and stacks them on narrow screens", async ({
  page,
}, testInfo) => {
  await page.goto("/visualizations/compare");
  const { left, right } = players(page);
  await page.getByLabel("Shared array").fill("3, banana");
  await page.getByRole("button", { name: "Apply to both" }).click();
  await expect(page.getByRole("alert")).toContainText("is not a whole number");
  await expect(left.getByRole("img", { name: /^Array: 42, 17, 68/ })).toBeVisible();
  await expect(right.getByRole("img", { name: /^Array: 42, 17, 68/ })).toBeVisible();

  await page.getByLabel("Shared array").fill("3, -2, 3, 0");
  await page.getByRole("button", { name: "Apply to both" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(left.getByRole("img", { name: /^Array: 3, -2, 3, 0\./ })).toBeVisible();
  await expect(right.getByRole("img", { name: /^Array: 3, -2, 3, 0\./ })).toBeVisible();
  await finish(left);
  await finish(right);
  await expect(left.getByRole("img", { name: /^Array: -2, 0, 3, 3\./ })).toBeVisible();
  await expect(right.getByRole("img", { name: /^Array: -2, 0, 3, 3\./ })).toBeVisible();

  const leftBounds = (await left.boundingBox())!;
  const rightBounds = (await right.boundingBox())!;
  if (page.viewportSize()!.width < 1024) {
    expect(rightBounds.y).toBeGreaterThanOrEqual(leftBounds.y + leftBounds.height);
  } else {
    expect(rightBounds.x).toBeGreaterThanOrEqual(leftBounds.x + leftBounds.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("sorting-comparison.png"), fullPage: true });
});
