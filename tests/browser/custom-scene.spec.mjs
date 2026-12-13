import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("builds a 2D and 3D scene, saves it, and reopens a portable copy", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/visualizations");
  await page.getByRole("link", { name: "Create a custom visualization" }).click();
  await expect(page).toHaveURL(/\/visualizations\/custom$/);
  await expect(page.getByRole("textbox", { name: "Scene name" })).toBeVisible();
  const palette = page.getByRole("region", { name: "Add to scene" });
  async function add(name) {
    const trigger = page.getByRole("button", { name: "Add layer", exact: true });
    if (await trigger.isVisible()) await trigger.click();
    await palette.getByRole("button", { name, exact: true }).click();
  }
  const layers = page.getByRole("region", { name: "Layers" });
  const inspector = page.getByRole("region", { name: "Inspector" });
  await add("Rectangle");
  await inspector.getByRole("textbox", { name: "Label" }).fill("Start");
  const canvas = page.getByLabel("2D scene canvas");
  await canvas.scrollIntoViewIfNeeded();
  const canvasBounds = await canvas.boundingBox();
  const centerX = canvasBounds.x + canvasBounds.width / 2;
  const centerY = canvasBounds.y + canvasBounds.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 18, centerY, { steps: 4 });
  await page.mouse.up();
  const xPosition = inspector.getByRole("spinbutton", { name: "X" });
  await expect.poll(async () => Number(await xPosition.inputValue())).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(xPosition).toHaveValue("0");
  await canvas.press("ArrowRight");
  await expect(xPosition).toHaveValue("5");
  await add("Array");
  await inspector.getByRole("textbox", { name: "Values" }).fill("3, 1, -2");
  await inspector.getByRole("textbox", { name: "Values" }).press("Enter");
  await add("Connector");
  await inspector.getByRole("textbox", { name: "Label" }).fill("Next");

  await add("Sphere");
  const spatial = page.getByLabel("3D scene canvas");
  await expect(spatial).toBeVisible();
  const priorView = await spatial.evaluate((element) => element.toDataURL());
  await page.getByRole("button", { name: "Orbit left" }).click();
  await expect.poll(() => spatial.evaluate((element) => element.toDataURL())).not.toBe(priorView);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(layers.getByRole("button", { name: "Sphere" })).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(layers.getByRole("button", { name: "Sphere" })).toBeVisible();

  await page.getByRole("textbox", { name: "Scene name" }).fill("Practice diagram");
  await page.getByRole("button", { name: "Save scene", exact: true }).click();
  await expect(page.getByText("Scene saved on this device.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Saved scenes" }).click();
  const library = page.getByRole("dialog", { name: "Saved scenes" });
  await library.getByRole("button", { name: "Open Practice diagram" }).click();
  await expect(layers.getByRole("button", { name: "Next" })).toBeVisible();
  await expect(page.getByLabel("3D scene canvas")).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = await downloadPromise;
  const file = await download.path();
  const exported = JSON.parse(await readFile(file, "utf8"));
  expect(exported.objects.find(({ kind }) => kind === "array").values).toEqual(["3", "1", "-2"]);
  expect(exported.connections).toHaveLength(1);
  await page.locator('input[type="file"]').setInputFiles({
    name: "practice-diagram.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await expect(
    page.getByText("Scene imported. Save it to keep a copy on this device."),
  ).toBeVisible();
  await expect(layers.getByRole("button", { name: "Start" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
  expect(errors).toEqual([]);
});
