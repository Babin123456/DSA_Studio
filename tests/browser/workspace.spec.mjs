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
  for (const destination of ["Dashboard", "Topic Tracks", "Problem Library", "My Sheets"]) {
    await expect(workspace.getByRole("link", { name: destination, exact: true })).toBeInViewport();
  }

  const studyTools = page.getByRole("navigation", { name: "Study tools", exact: true });
  for (const destination of ["Revision", "Bookmarks", "Notes Library", "Progress"]) {
    await expect(studyTools.getByRole("link", { name: destination, exact: true })).toBeVisible();
  }
  const lastTopic = page
    .getByRole("navigation", { name: "Topics", exact: true })
    .getByRole("link")
    .last();
  await lastTopic.scrollIntoViewIfNeeded();
  await expect(lastTopic).toBeInViewport();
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
  await expect(
    studyTools.getByRole("link", { name: "Study Sessions", exact: true }),
  ).toHaveAttribute("href", "/study");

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

test("workspace and study tools collapse independently", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Weekly goal" })).toBeVisible();
  const mobile = page.viewportSize().width < 768;
  if (mobile) await page.getByRole("button", { name: "Toggle sidebar" }).click();

  const workspace = page.getByRole("navigation", { name: "Workspace", exact: true });
  const studyTools = page.getByRole("navigation", { name: "Study tools", exact: true });
  const workspaceToggle = workspace.getByRole("button", { name: "Workspace" });
  const studyToggle = studyTools.getByRole("button", { name: "Study tools" });
  const dashboard = workspace.getByRole("link", { name: "Dashboard" });
  const revision = studyTools.getByRole("link", { name: "Revision" });

  await expect(workspaceToggle).toHaveAttribute("aria-expanded", "true");
  await expect(studyToggle).toHaveAttribute("aria-expanded", "true");

  await workspaceToggle.press("Enter");
  await expect(workspaceToggle).toHaveAttribute("aria-expanded", "false");
  await expect(dashboard).toBeHidden();
  await expect(revision).toBeVisible();

  await studyToggle.click();
  await expect(studyToggle).toHaveAttribute("aria-expanded", "false");
  await expect(revision).toBeHidden();

  // Collapsed sections should leave only a small gap between their heading buttons.
  await expect
    .poll(async () => {
      const first = await workspaceToggle.boundingBox();
      const second = await studyToggle.boundingBox();
      return first && second ? second.y - first.y - first.height : Infinity;
    })
    .toBeLessThanOrEqual(12);

  if (!mobile) {
    await page.getByTitle("Collapse sidebar").click();
    await expect(workspaceToggle).toBeHidden();
    await expect(dashboard).toBeVisible();
    await expect(revision).toBeVisible();
    await page.getByTitle("Expand sidebar").click();
    await expect(dashboard).toBeHidden();
    await expect(revision).toBeHidden();
  }

  await workspaceToggle.click();
  await expect(dashboard).toBeVisible();
  await expect(revision).toBeHidden();
  await studyToggle.click();
  await expect(revision).toBeVisible();
});

const surfaceHues = {
  "clean-slate": null,
  "cozy-room": 32,
  "greenhouse-studio": 152,
  "mountain-observatory": 258,
  christmas: 158,
};

for (const mode of ["light", "dark"]) {
  test(
    "all five themes apply their expected surface tint in " + mode + " mode",
    async ({ page }) => {
      await page.addInitScript((value) => {
        localStorage.setItem("dsa-sheet-theme", value);
      }, mode);
      await page.goto("/");

      const banner = page.getByRole("banner");
      const backdrop = page.locator(".workspace-backdrop");
      const slate = {
        light: {
          canvas: "rgb(239, 239, 235)",
          surface: "rgb(250, 251, 247)",
          card: "rgb(253, 253, 249)",
          hero: "rgb(36, 57, 52)",
          accent: "rgb(37, 73, 65)",
          selected: "rgb(224, 237, 207)",
          goalIcon: "rgb(181, 216, 237)",
          goalSurface: "rgb(222, 237, 247)",
          stats: {
            library: ["rgb(229, 213, 245)", "rgb(214, 191, 240)"],
            solved: ["rgb(215, 233, 200)", "rgb(196, 222, 192)"],
            remaining: ["rgb(207, 230, 243)", "rgb(181, 216, 237)"],
            review: ["rgb(247, 227, 175)", "rgb(237, 208, 146)"],
          },
        },
        dark: {
          canvas: "rgb(24, 28, 29)",
          surface: "rgb(35, 41, 42)",
          card: "rgb(37, 43, 44)",
          hero: "rgb(38, 61, 54)",
          accent: "rgb(181, 217, 176)",
          selected: "rgb(44, 65, 49)",
          goalIcon: "rgb(53, 83, 106)",
          goalSurface: "rgb(37, 54, 64)",
          stats: {
            library: ["rgb(47, 40, 59)", "rgb(78, 65, 100)"],
            solved: ["rgb(39, 56, 46)", "rgb(55, 87, 69)"],
            remaining: ["rgb(37, 54, 64)", "rgb(53, 83, 106)"],
            review: ["rgb(56, 47, 35)", "rgb(96, 74, 48)"],
          },
        },
      };
      const palette = slate[mode];
      const progress = page.locator(".bg-surface").filter({
        has: page.getByText("DSA Progress", { exact: true }),
      });
      for (const [preset, hue] of Object.entries(surfaceHues)) {
        await page.evaluate((value) => {
          localStorage.setItem("dsa-studio-theme-preset", value);
        }, preset);
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", preset);
        const isCleanSlate = preset === "clean-slate";
        const tone = mode === "dark" ? "0.245 0.017" : "0.975 0.01";
        const surface = isCleanSlate ? palette.surface : `oklch(${tone} ${hue} / 0.96)`;
        await expect(progress).toHaveCSS("background-color", surface);
        await expect(banner).not.toHaveCSS("background-color", surface);
        await expect(backdrop).toHaveCSS("background-image", "none");
        if (isCleanSlate) {
          await expect(backdrop).toHaveCSS("background-color", palette.canvas);
          await expect(banner).toHaveCSS("background-color", palette.card);
          await expect(banner).toHaveCSS("background-image", "none");
          const hero = page.locator(".dashboard-hero");
          await expect(hero).toHaveCSS("background-color", palette.hero);
          await expect(hero.getByRole("link", { name: "Study sessions" })).toHaveCSS(
            "background-color",
            "rgb(197, 230, 143)",
          );
          const goal = page.locator(".dashboard-goal");
          await expect(goal).toHaveCSS("background-color", palette.goalSurface);
          await expect(goal.locator(".dashboard-goal-icon")).toHaveCSS(
            "background-color",
            palette.goalIcon,
          );

          for (const [name, [surfaceColor, iconColor]] of Object.entries(palette.stats)) {
            const stat = page.locator(`.dashboard-stat[data-tone="${name}"]`);
            await expect(stat).toHaveCSS("background-color", surfaceColor);
            await expect(stat).toHaveCSS("background-image", "none");
            await expect(stat.locator(".dashboard-stat-icon")).toHaveCSS(
              "background-color",
              iconColor,
            );
          }
          for (const panel of [hero, goal, progress]) {
            await expect(panel).toHaveCSS("background-image", "none");
          }

          const mobile = page.viewportSize().width < 768;
          if (mobile) await page.getByRole("button", { name: "Toggle sidebar" }).click();
          const dashboard = page
            .getByRole("navigation", { name: "Workspace", exact: true })
            .getByRole("link", { name: "Dashboard" });
          await expect(dashboard).toHaveCSS("background-color", palette.selected);
          if (mobile) await page.getByRole("button", { name: "Close sidebar" }).click();
        } else {
          await expect(banner).toHaveCSS("background-image", "none");
        }
      }

      const themeTrigger = page.getByRole("button", { name: "Open theme library" });
      await themeTrigger.click();
      const library = page.getByRole("dialog", { name: "Theme Library" });
      const preview = page.locator(".clean-slate-preview");
      await expect(preview).toHaveCSS("background-color", palette.canvas);
      await expect(preview.locator(".clean-slate-preview-window span").last()).toHaveCSS(
        "border-inline-start-color",
        palette.accent,
      );
      const modeControls = library.getByRole("group", { name: "Color mode" });
      const nextMode = modeControls.getByRole("button", {
        name: mode === "dark" ? "Light" : "Dark",
      });
      await expect(nextMode).toHaveAttribute("aria-pressed", "false");
      await nextMode.click();
      await expect(nextMode).toHaveAttribute("aria-pressed", "true");
      await expect(preview).toHaveCSS(
        "background-color",
        slate[mode === "dark" ? "light" : "dark"].canvas,
      );
      await expect(
        library.locator(
          `img[src$="/mountain-observatory/thumb-${mode === "dark" ? "day" : "night"}.webp"]`,
        ),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(library).toBeHidden();
      await expect(themeTrigger).toBeFocused();
    },
  );
}

test("christmas theme loads only selected full-size artwork and respects the artwork toggle", async ({
  page,
}) => {
  const themeRequests = [];
  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname.startsWith("/themes/")) {
      themeRequests.push(pathname);
    }
  });

  await page.addInitScript(() => {
    localStorage.setItem("dsa-sheet-theme", "light");
    localStorage.setItem("dsa-studio-theme-preset", "christmas");
  });
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("data-theme", "christmas");
  await expect(page.locator("html")).toHaveAttribute("data-theme-artwork", "true");
  await expect(page.locator('img[src="/themes/christmas/day.webp"]')).toHaveCount(1);
  await expect(page.locator('img[src="/themes/christmas/night.webp"]')).toHaveCount(0);

  // Only the selected preset's light full-size artwork should be requested on initial load.
  expect(themeRequests).toEqual(["/themes/christmas/day.webp"]);

  // Opening the Theme Library requests thumbnails only, not unselected full-size artwork.
  themeRequests.length = 0;
  await page.getByRole("button", { name: "Open theme library" }).click();
  await expect(page.getByRole("button", { name: /Christmas/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator('img[src="/themes/christmas/thumb-day.webp"]')).toBeVisible();
  expect(themeRequests.every((p) => p.includes("/thumb-"))).toBe(true);

  // Toggling Background Artwork off removes the image while retaining the Christmas theme.
  const toggle = page.getByRole("switch", { name: /Background Artwork/i });
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "christmas");
  await expect(page.locator("html")).toHaveAttribute("data-theme-artwork", "false");
  await expect(page.locator('img[src="/themes/christmas/day.webp"]')).toHaveCount(0);
});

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
