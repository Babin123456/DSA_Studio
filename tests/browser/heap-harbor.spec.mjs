import { expect, test } from "@playwright/test";

test("play Heap Harbor without WebGL and return to the picker", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByRole("main")).not.toBeEmpty();
  const workspaceHeading = page.getByRole("heading", { name: "Dashboard" });
  await expect(workspaceHeading).toBeVisible();

  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Mini games" })).toBeVisible();
  await dialog.getByRole("button", { name: /Heap Harbor/ }).click();

  const game = dialog.getByTestId("heap-harbor");
  await expect(game).toBeVisible();
  await expect(dialog.locator("canvas")).toHaveCount(0);
  await expect(dialog.getByRole("tab", { name: "Practice" })).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  await dialog.getByTestId("heap-harbor-place-action").click();
  await expect(game).toHaveAttribute("data-heap", "4");
  await dialog.getByTestId("heap-harbor-place-action").click();
  await expect(game).toHaveAttribute("data-heap", "4,7");

  await dialog.getByRole("button", { name: "All games" }).click();
  await expect(dialog.getByRole("heading", { name: "Mini games" })).toBeVisible();
  await expect(page.locator("main")).toContainText("What will you practice today?");
  await page.getByRole("button", { name: "Close mini games" }).click();
  await expect(workspaceHeading).toBeVisible();
  await expect(page.getByText("What will you practice today?")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
