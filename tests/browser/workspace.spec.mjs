import { expect, test } from "@playwright/test";

test("the workspace keeps a small top inset before and after hydration", async ({
  page,
  viewport,
}) => {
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
    if (viewport && viewport.width >= 768) {
      await expect(sidebar).toBeVisible();
      expect((await sidebar.boundingBox())?.y).toBe(6);
    }
  };

  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(banner).toHaveCSS("position", "sticky");
    await assertTopInset();
  } finally {
    releaseScripts();
  }

  await expect(
    page.getByRole("button", { name: /Switch to (day|night) mode/ }).locator("svg"),
  ).toBeVisible();
  await assertTopInset();
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await assertTopInset();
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
