import { expect, test } from "@playwright/test";

test("the workspace keeps a small top inset before and after hydration", async ({
  page,
  viewport,
}) => {
  const desktop = viewport.width >= 768;
  if (desktop) {
    await page.setViewportSize({ width: 768, height: viewport.height });
  }
  await page.addInitScript(() => {
    localStorage.setItem("dsa-studio-sidebar-width", "450");
    localStorage.setItem("dsa-studio-theme-preset", "greenhouse-studio");
  });
  let releaseScripts;
  const scriptsReady = new Promise((resolve) => {
    releaseScripts = resolve;
  });
  await page.route("**/assets/*.js", async (route) => {
    await scriptsReady;
    await route.continue();
  });

  const banner = page.getByRole("banner");
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  const assertTopInset = async () => {
    await expect(banner).toBeVisible();
    expect((await banner.boundingBox())?.y).toBe(6);
    if (desktop) {
      await expect(sidebar).toBeVisible();
      const sidebarBox = await sidebar.boundingBox();
      expect(sidebarBox?.y).toBe(6);
      const expectedWidth = Math.min(450, page.viewportSize().width * 0.4);
      expect(sidebarBox?.width).toBeCloseTo(expectedWidth, 0);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  };

  let initialHeader;
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(banner).toHaveCSS("position", "sticky");
    await assertTopInset();
    initialHeader = await banner.boundingBox();
  } finally {
    releaseScripts();
  }

  await page.waitForLoadState("domcontentloaded");
  await expect(page.getByRole("button", { name: "Open theme library" })).toHaveText("Cedar Vale");
  await assertTopInset();
  expect(await banner.boundingBox()).toEqual(initialHeader);
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await assertTopInset();
  if (desktop) {
    await page.setViewportSize({ width: 1366, height: viewport.height });
    await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width)).toBe(450);
    await assertTopInset();
  }
});

test("workspace navigation lives in the sidebar and Go Pro stays in the header", async ({
  page,
}) => {
  const response = await page.goto("/");
  expect(response.status()).toBe(200);
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");

  await expect(page.getByRole("link", { name: "Browse problems" })).toBeVisible();
  if (page.viewportSize().width < 768) {
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
  }

  const workspace = page.getByRole("navigation", { name: "Workspace", exact: true });
  for (const destination of ["Dashboard", "Topic Tracks", "My Sheets"]) {
    await expect(workspace.getByRole("link", { name: destination, exact: true })).toBeInViewport();
  }

  const studyTools = page.getByRole("navigation", { name: "Study tools", exact: true });
  for (const destination of ["Revision", "Bookmarks", "Notes Library", "Progress"]) {
    await expect(studyTools.getByRole("link", { name: destination, exact: true })).toBeVisible();
  }
  await studyTools.getByRole("link", { name: "Progress", exact: true }).scrollIntoViewIfNeeded();
  await expect(studyTools.getByRole("link", { name: "Progress", exact: true })).toBeInViewport();
  expect(
    await page.locator('[data-sidebar="content"]').evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(0);

  const visualizationLab = page.getByRole("navigation", {
    name: "Visualization Lab",
    exact: true,
  });
  await expect(
    visualizationLab.getByRole("link", { name: "Visualization Lab", exact: true }),
  ).toBeInViewport();
  await expect(visualizationLab.getByRole("link", { name: "Source", exact: true })).toHaveCount(0);
  await expect(workspace.getByRole("link", { name: "Problem Library", exact: true })).toHaveCount(
    0,
  );

  await visualizationLab.getByRole("link", { name: "Visualization Lab", exact: true }).click();
  await expect(page).toHaveURL(/\/visualizations\/?$/);
  const pro = page.getByRole("banner").getByRole("link", { name: "Go Pro" });
  await expect(pro).toBeVisible();
  await pro.click();
  await expect(page.getByRole("heading", { name: "Plans and pricing" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize().width,
  );
});

const surfaceHues = {
  "clean-slate": 242,
  "cozy-room": 13,
  "greenhouse-studio": 180,
  "mountain-observatory": 280,
};

for (const mode of ["light", "dark"]) {
  test("all four themes use the same card tint family in " + mode + " mode", async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.setItem("dsa-sheet-theme", value);
    }, mode);
    await page.goto("/");

    const banner = page.getByRole("banner");
    const progress = page.locator(".bg-surface").filter({
      has: page.getByText("DSA Progress", { exact: true }),
    });
    for (const [preset, hue] of Object.entries(surfaceHues)) {
      await page.evaluate((value) => {
        localStorage.setItem("dsa-studio-theme-preset", value);
      }, preset);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", preset);
      const tone = mode === "light" ? "0.96 0.014" : "0.285 0.023";
      const opacity = preset === "clean-slate" ? "" : " / 0.96";
      const surface = `oklch(${tone} ${hue}${opacity})`;
      await expect(progress).toHaveCSS("background-color", surface);
      await expect(banner).not.toHaveCSS("background-color", surface);
    }
  });
}

test("wallpaper selections update the palette and live 3D scene", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("dsa-sheet-theme", "dark");
    localStorage.setItem("dsa-studio-theme-preset", "mountain-observatory");
  });
  await page.goto("/visualizations/bubble-sort");
  await expect(page.locator('img[src="/themes/mountain-observatory/night.webp"]')).toHaveCount(1);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  const canvas = page.getByRole("img", { name: /3D view/ });
  await expect(canvas).toBeVisible();
  const readPalette = () =>
    page.evaluate(() => {
      const tokens = getComputedStyle(document.documentElement);
      return ["--primary", "--accent", "--card"].map((token) => tokens.getPropertyValue(token));
    });
  const city = await readPalette();
  const inspectScene = () => canvas.evaluate((element) => element.toDataURL());
  const cityScene = await inspectScene();
  await page.getByRole("button", { name: "Open theme library" }).click();
  await page.getByRole("button", { name: /Copper Canyon/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "cozy-room");
  const canyon = await readPalette();
  expect(canyon[0]).toContain("174");
  expect(canyon.every((token, index) => token !== city[index])).toBe(true);
  await expect.poll(inspectScene).not.toBe(cityScene);
});

test("guest visitors are redirected from private routes and OAuth navigation stays same-origin", async ({
  page,
  request,
}) => {
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/profile");
  const callback = await request.get("/auth/callback", {
    params: { next: "https://example.com/" },
    maxRedirects: 0,
  });
  expect(callback.status()).toBe(303);
  const location = callback.headers().location;
  expect(location).toMatch(/^\/login\?/);
  expect(new URL(location, page.url()).searchParams.get("next")).toBe("/");
  expect(callback.headers()["referrer-policy"]).toBe("no-referrer");
  expect(callback.headers()["cache-control"]).toContain("no-store");
});

test("Dijkstra explores a corrected path and pins a comparison frame in 3D", async ({ page }) => {
  await page.goto("/visualizations/dijkstra-shortest-path");

  const player = page.getByRole("region", { name: /Dijkstra.* player/ });
  await expect(player).toHaveAttribute("aria-busy", "false", { timeout: 60_000 });
  await player.getByRole("button", { name: "Later relaxation", exact: true }).click();
  await expect(player.getByRole("img", { name: /Weighted graph from A/ })).toBeVisible();

  const walkthrough = player.getByRole("navigation", { name: "Walkthrough steps" });
  await walkthrough.getByRole("button", { name: /Relax edge A.B/ }).click();
  await player.getByRole("button", { name: "B, distance 8, Tentative", exact: true }).click();
  await expect(player.getByText(/A . B .* Total 8/)).toBeVisible();

  await player.getByRole("button", { name: "3D + time", exact: true }).click();
  const time = player.getByRole("region", { name: "3D time view" });
  await time.getByRole("button", { name: "Pin current step" }).click();
  const operations = time.getByRole("combobox", { name: "Jump to an operation" });
  const correctedFrame = await operations
    .getByRole("option", { name: /Improve B/ })
    .last()
    .getAttribute("value");
  await operations.selectOption(correctedFrame);
  await expect(player.getByRole("img", { name: /3D view/ })).toBeVisible();
  await expect(player.getByText(/A . C . B .* Total 3/)).toBeVisible();
  await expect(time.getByRole("list", { name: "State changes" })).toContainText(/B distance 8 . 3/);
  await time.getByRole("button", { name: "Go to pinned step" }).click();
  await expect(player.getByText(/A . B .* Total 8/)).toBeVisible();
});

test("Merge Sort exposes splits and Binary Search respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/visualizations/merge-sort");
  const merge = page.getByRole("region", { name: "Merge Sort player" });
  await expect(merge).toHaveAttribute("aria-busy", "false", { timeout: 60_000 });
  await merge.getByRole("button", { name: "Next step", exact: true }).click();
  const tree = merge.getByRole("region", { name: "Merge sort recursion and working arrays" });
  await expect(tree.getByText("Split into two smaller ranges")).toBeVisible();
  await expect(tree.getByRole("region", { name: "Left half" })).toBeVisible();
  await expect(tree.getByRole("region", { name: "Right half" })).toBeVisible();

  await page.goto("/visualizations/binary-search");
  const search = page.getByRole("region", { name: "Binary Search player" });
  await expect(search).toHaveAttribute("aria-busy", "false", { timeout: 60_000 });
  const next = search.getByRole("button", { name: "Next step", exact: true });
  await next.click();
  await search.getByRole("button", { name: "Right half", exact: true }).click();
  await next.click();
  const board = search.getByRole("region", { name: "Binary Search candidate range" });
  await expect(board.getByText("3 possible positions")).toBeVisible();
  const ruledOut = board.locator(".lesson-search-drop").first();
  await expect(ruledOut).toBeVisible();
  await expect(ruledOut).toHaveCSS("animation-name", "none");
});

test("fullscreen keeps the 3D step and moves pieces with touch or mouse", async ({
  page,
  isMobile,
  context,
}) => {
  if (isMobile) {
    await page.addInitScript(() => {
      Object.defineProperty(document, "fullscreenEnabled", { value: false });
    });
  }
  await page.goto("/visualizations/bubble-sort");
  const player = page.getByRole("region", { name: "Bubble Sort player" });
  await expect(player).toHaveAttribute("aria-busy", "false", { timeout: 60_000 });
  await player.getByRole("button", { name: "3D", exact: true }).click();
  await player.getByRole("button", { name: "Enter fullscreen" }).click();

  const presentation = page.getByRole("dialog", { name: "Bubble Sort fullscreen" });
  await expect(presentation).toBeVisible();
  if (isMobile) await expect(presentation).toHaveAttribute("data-lesson-presentation", "expanded");
  await expect(presentation.getByRole("button", { name: "Next step", exact: true })).toBeEnabled();
  await expect(presentation.getByRole("button", { name: "Custom input" })).toHaveCount(0);
  await expect(presentation.getByRole("list", { name: "3D visual legend" })).toHaveCount(0);
  const timelineToggle = presentation.locator('summary[aria-label="Timeline and speed"]');
  await timelineToggle.click();
  const timeline = presentation.getByRole("slider", { name: "Step timeline" });
  const previousStep = await timeline.getAttribute("aria-valuetext");
  await timelineToggle.click();
  const settingsToggle = presentation.locator('summary[aria-label="3D settings"]');
  await settingsToggle.click();
  await presentation.getByRole("combobox", { name: "3D graphics" }).selectOption("simple");
  await settingsToggle.click();
  await presentation.getByRole("button", { name: "Move pieces", exact: true }).click();
  const canvas = presentation.getByRole("img", { name: /3D view/ });
  const bounds = await canvas.evaluate((element) => {
    const { width, height, x, y } = element.getBoundingClientRect();
    return { width, height, x, y, screenWidth: innerWidth, screenHeight: innerHeight };
  });
  expect(bounds.x).toBeLessThan(3);
  expect(bounds.y).toBeLessThan(3);
  expect(bounds.width).toBeGreaterThanOrEqual(bounds.screenWidth - 3);
  expect(bounds.height).toBeGreaterThanOrEqual(bounds.screenHeight - 3);
  const point = await canvas.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const scale = Math.min(rect.width / 680, rect.height / 320);
    return {
      x: rect.x + (rect.width - 680 * scale) / 2 + 474 * scale,
      y: rect.y + (rect.height - 320 * scale) / 2 + 153 * scale,
    };
  });

  if (isMobile) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ ...point, id: 0 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: point.x + 21, y: point.y - 17, id: 0 }],
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 35, point.y - 24, { steps: 4 });
    await page.mouse.up();
  }
  const reset = presentation.getByRole("button", { name: "Reset pieces" });
  await expect(reset).toBeVisible();
  await timelineToggle.click();
  await expect(timeline).toHaveAttribute("aria-valuetext", previousStep);
  await timelineToggle.click();
  await reset.click();
  await expect(reset).toHaveCount(0);
  await presentation.getByRole("button", { name: "Exit fullscreen" }).click();
  await expect(player.getByRole("button", { name: "Enter fullscreen" })).toBeVisible();
  await expect(player.getByRole("slider", { name: "Step timeline" })).toHaveAttribute(
    "aria-valuetext",
    previousStep,
  );
});

test("2D fullscreen keeps the weighted graph and hides the walkthrough", async ({ page }) => {
  await page.goto("/visualizations/dijkstra-shortest-path");
  const player = page.getByRole("region", { name: /Dijkstra.* player/ });
  await expect(player).toHaveAttribute("aria-busy", "false", { timeout: 60_000 });
  await player.getByRole("button", { name: "Enter fullscreen" }).click();
  const fullscreen = page.getByRole("dialog", { name: /Dijkstra.* fullscreen/ });
  await expect(fullscreen.getByRole("img", { name: /Weighted graph from/ })).toBeVisible();
  await expect(fullscreen.getByRole("heading", { name: "Pseudocode" })).toHaveCount(0);
  await expect(
    fullscreen.getByRole("region", { name: "Distances and route selection" }),
  ).toHaveCount(0);
  const stageBounds = await fullscreen.locator(".visualization-stage").evaluate((stage) => {
    const { width, height } = stage.getBoundingClientRect();
    return { width, height, windowWidth: innerWidth, windowHeight: innerHeight };
  });
  expect(stageBounds.width).toBeGreaterThanOrEqual(stageBounds.windowWidth - 3);
  expect(stageBounds.height).toBeGreaterThanOrEqual(stageBounds.windowHeight - 3);
  await fullscreen.getByRole("button", { name: "Exit fullscreen" }).click();
  await expect(player.getByRole("heading", { name: "Pseudocode" })).toBeVisible();
});
