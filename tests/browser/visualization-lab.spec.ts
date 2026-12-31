import { expect, test, type Locator } from "@playwright/test";

async function expectBinarySearchValues(player: Locator, values: number[]) {
  const board = player.getByRole("region", { name: "Binary Search candidate range" });
  await expect(board).toBeVisible();
  const items = board.getByRole("listitem");
  await expect(items).toHaveCount(values.length);
  for (const [index, value] of values.entries()) {
    await expect(
      board.getByRole("listitem", { name: new RegExp(`^Index ${index}, value ${value},`) }),
    ).toBeVisible();
  }
}

test("a guest can filter lessons and try custom algorithm input", async ({
  page,
  viewport,
  isMobile,
}) => {
  await page.goto("/visualizations");
  const lab = page.getByRole("main");
  await expect(lab.getByRole("heading", { name: "Visualization Lab" })).toBeVisible();
  // The theme icon appears when client preferences have been restored after hydration.
  await expect(
    page.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
  ).toBeVisible();

  const lessonLink = (name: string) =>
    lab.getByRole("link").filter({ has: page.getByRole("heading", { name, exact: true }) });
  const selectionSort = lessonLink("Selection Sort");
  await expect(selectionSort).toBeVisible();
  await lab.getByRole("combobox", { name: "Topic" }).selectOption("binary-search");
  await expect(selectionSort).toHaveCount(0);
  await lessonLink("Binary Search").click();
  await expect(page).toHaveURL(/\/visualizations\/binary-search$/);

  const player = page.getByRole("region", { name: "Binary Search player" });
  const timeline = player.getByRole("slider", { name: "Step timeline" });
  await expect(timeline).toHaveValue("0");
  await player.getByRole("button", { name: "Next step", exact: true }).click();
  await expect(timeline).toHaveValue("1");
  await expect(player.getByRole("heading", { name: "Compare the midpoint" })).toBeVisible();

  await player.getByRole("button", { name: "Custom input" }).click();
  const input = player.getByRole("textbox");
  const apply = player.getByRole("button", { name: "Apply input" });
  await input.fill("not an array");
  await apply.click();
  await expect(player.getByRole("alert")).toContainText("Use target | sorted values");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(timeline).toHaveValue("1");

  await input.fill("4 | -2, 0, 4, 9");
  await apply.click();
  await expect(player.getByRole("alert")).toHaveCount(0);
  await expect(timeline).toHaveValue("0");
  await expectBinarySearchValues(player, [-2, 0, 4, 9]);

  if (isMobile && viewport) {
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(0);
  }
});

test("shares the applied custom input and step in a fresh browser", async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("Clipboard unavailable")) },
    });
  });
  await page.goto("/visualizations/binary-search");
  await expect(
    page.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
  ).toBeVisible();
  const player = page.getByRole("region", { name: "Binary Search player" });
  await player.getByRole("button", { name: "Custom input" }).click();
  await player.getByRole("textbox").fill("4 | -2, 0, 4, 9");
  await player.getByRole("button", { name: "Apply input" }).click();
  await player.getByRole("button", { name: "Next step", exact: true }).click();
  await expect(page).toHaveURL(/\/visualizations\/binary-search$/);

  await player.getByRole("button", { name: "Copy custom step link" }).click();
  const fallback = await player.getByText(/^Copy this link:/).innerText();
  const url = new URL(fallback.replace("Copy this link: ", ""));
  expect(url.searchParams.get("step")).toBe("2");
  expect(url.searchParams.get("trace")).toBe("v1:4 | -2, 0, 4, 9");

  const fresh = await browser.newPage();
  try {
    await fresh.goto(url.href);
    await expect(
      fresh.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
    ).toBeVisible();
    const restored = fresh.getByRole("region", { name: "Binary Search player" });
    await expect(restored.getByRole("slider", { name: "Step timeline" })).toHaveValue("1");
    await expectBinarySearchValues(restored, [-2, 0, 4, 9]);
    await restored.getByRole("button", { name: "Custom input" }).click();
    await expect(restored.getByRole("textbox")).toHaveValue("4 | -2, 0, 4, 9");
  } finally {
    await fresh.close();
  }
});

test("rejects invalid or oversized shared inputs and keeps step-only links working", async ({
  page,
}) => {
  const player = page.getByRole("region", { name: "Binary Search player" });
  const timeline = player.getByRole("slider", { name: "Step timeline" });
  for (const value of ["v1:not an array", "v1:" + "1".repeat(1025)]) {
    const query = new URLSearchParams({ step: "2", trace: value });
    await page.goto("/visualizations/binary-search?" + query.toString());
    await expect(player.getByRole("alert")).toHaveText(
      "This shared input is invalid. The default example has been loaded.",
    );
    await expect(timeline).toHaveValue("0");
  }

  await page.goto("/visualizations/binary-search?step=2");
  await expect(timeline).toHaveValue("1");
  await expect(player.getByRole("alert")).toHaveCount(0);
  await expect(player.getByRole("button", { name: "Copy step link", exact: true })).toBeVisible();
});

test("restores the shared array operation and its selected step", async ({ page }) => {
  const query = new URLSearchParams({ step: "2", trace: "v1:5, 2, 9 | swap | 0 | 2" });
  await page.goto("/visualizations/array-operations?" + query.toString());
  const player = page.getByRole("region", { name: "Array Operations player" });
  await expect(player.getByRole("slider", { name: "Step timeline" })).toHaveValue("1");
  await expect(player.getByRole("button", { name: "Swap", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(player.getByRole("textbox", { name: "Array values" })).toHaveValue("5, 2, 9");
  await expect(player.getByRole("spinbutton", { name: "Second index" })).toHaveValue("2");
  await expect(player.getByRole("button", { name: "Copy custom step link" })).toBeVisible();
});

test("shares the normalized values of a valid array operation", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("Clipboard unavailable")) },
    });
  });
  await page.goto("/visualizations/array-operations");
  await expect(
    page.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
  ).toBeVisible();

  const player = page.getByRole("region", { name: "Array Operations player" });
  await player.getByRole("button", { name: "Update", exact: true }).click();
  await player.getByRole("spinbutton", { name: "Index", exact: true }).fill("1");
  await player.getByRole("spinbutton", { name: "Value", exact: true }).fill("0".repeat(195) + "5");
  await player.getByRole("button", { name: "Trace update" }).click();
  await player.getByRole("button", { name: "Next step", exact: true }).click();
  await player.getByRole("button", { name: "Copy custom step link" }).click();

  const feedback = await player.getByText(/^Copy this link:/).innerText();
  await page.goto(feedback.replace("Copy this link: ", ""));
  await expect(player.getByRole("alert")).toHaveCount(0);
  await expect(player.getByRole("slider", { name: "Step timeline" })).toHaveValue("1");
  await expect(player.getByRole("spinbutton", { name: "Value", exact: true })).toHaveValue("5");
});

test("explores a spatial matrix without losing the current lesson step", async ({ page }) => {
  await page.goto("/visualizations/spiral-matrix");
  await expect(
    page.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
  ).toBeVisible();

  const player = page.getByRole("region", { name: /player$/ });
  const step = player.getByRole("slider", { name: "Step timeline" });
  await player.getByRole("button", { name: "3D", exact: true }).click();
  const scene = player.getByRole("img", { name: /^3D view\. Matrix/ });
  await expect(scene).toBeVisible();
  const frame = () =>
    scene.evaluate((canvas) => {
      const ctx = (canvas as HTMLCanvasElement).getContext("2d")!;
      const { width, height } = canvas as HTMLCanvasElement;
      return ctx
        .getImageData(0, 0, width, height)
        .data.some((channel, i) => i % 4 === 3 && channel > 0);
    });
  await expect.poll(frame).toBe(true);

  await player.getByText("Camera controls", { exact: true }).click();
  const before = await scene.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  await player.getByRole("slider", { name: "Rotate" }).press("ArrowRight");
  await expect
    .poll(() => scene.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL()))
    .not.toBe(before);
  await player.getByText("Camera controls", { exact: true }).click();

  await player.getByRole("button", { name: "Next step", exact: true }).click();
  await expect(step).toHaveValue("1");
  await player.getByRole("combobox", { name: "Display" }).selectOption("Traversal");
  await expect(player.getByRole("img", { name: /^3D view\. Traversal/ })).toBeVisible();
  await player.getByText("Scene values", { exact: true }).click();
  await expect(player.getByRole("list", { name: "Traversal" })).toContainText("1");

  await player.getByRole("button", { name: "2D", exact: true }).click();
  await expect(step).toHaveValue("1");
  await expect(player.getByRole("region", { name: "Row 0" })).toBeVisible();
});

test("reduced motion keeps manual 3D stepping and announces the active line", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/visualizations/binary-search");
  const player = page.getByRole("region", { name: "Binary Search player" });
  await expect(player.getByRole("button", { name: "Play execution" })).toBeDisabled();
  await player.getByRole("button", { name: "3D + time", exact: true }).click();
  await player.press("ArrowRight");
  const status = player.locator("[data-step-summary]");
  await expect(status).toContainText("Step 2 of");
  await expect(status).toContainText("Pseudocode line 2");
  await expect(player.locator("canvas")).toHaveAccessibleName(/Midpoint/);
});
