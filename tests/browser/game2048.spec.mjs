import { expect, test } from "@playwright/test";

const BEST_SCORE_KEY = "dsa-studio:2048:best-score:v1";

async function dispatchTouchSwipe(page, board, direction) {
  const box = await board.boundingBox();
  if (!box) throw new Error("2048 board bounding box unavailable");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const delta = 80;
  const end = {
    left: [cx - delta, cy],
    right: [cx + delta, cy],
    up: [cx, cy - delta],
    down: [cx, cy + delta],
  }[direction];

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: cx, y: cy, id: 1 }],
    });
    const steps = 4;
    for (let i = 1; i <= steps; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            x: cx + ((end[0] - cx) * i) / steps,
            y: cy + ((end[1] - cy) * i) / steps,
            id: 1,
          },
        ],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.detach();
  }
}

test("open 2048 from Arcade without WebGL, play, trap focus, cancel Escape, and persist best score", async ({
  page,
  isMobile,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const open = page.getByRole("button", { name: "Mini games", exact: true });
  await expect(page.getByRole("main")).not.toBeEmpty();
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Mini games" })).toBeVisible();

  // Explicit 5-card order without horizontal overflow.
  const cardTitles = await dialog.locator(".arcade-card strong").allTextContents();
  expect(cardTitles).toEqual([
    "Pocket Earth",
    "Bubble Bloom",
    "Neon Rush",
    "Sky Stack",
    "2048",
    "Heap Harbor",
  ]);
  const card2048 = dialog.getByRole("button", { name: /2048/ });
  await expect
    .poll(() => card2048.locator("img").evaluate((img) => img.complete && img.naturalWidth > 0))
    .toBe(true);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  await card2048.click();
  const board = dialog.getByTestId("game2048-board");
  await expect(board).toBeVisible();
  await expect(dialog.locator("canvas")).toHaveCount(0);
  await expect(board.locator("[data-tile-id]")).toHaveCount(2);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  const scoreEl = dialog.getByTestId("score-value");
  const bestEl = dialog.getByTestId("best-score-value");

  const performMove = async (direction) => {
    if (isMobile) {
      await dispatchTouchSwipe(page, board, direction);
    } else {
      const key = {
        left: "ArrowLeft",
        right: "ArrowRight",
        up: "KeyW",
        down: "KeyS",
      }[direction];
      await page.keyboard.press(key);
    }
  };

  // Exercise all four directions and keep playing within a bounded loop until a merge scores > 0.
  const cycle = ["left", "up", "right", "down"];
  let achievedScore = 0;
  for (let i = 0; i < 40; i++) {
    await performMove(cycle[i % cycle.length]);
    achievedScore = Number(await scoreEl.textContent());
    if (i >= 3 && achievedScore > 0) break;
  }
  expect(achievedScore).toBeGreaterThan(0);

  // Undo reverts the last valid move and disables Undo.
  const undoBtn = dialog.getByRole("button", { name: "Undo" });
  await expect(undoBtn).toBeEnabled();
  await undoBtn.click();
  await expect(undoBtn).toBeDisabled();

  // Make one more valid move so restart confirmation is active.
  for (const dir of cycle) {
    await performMove(dir);
    if (await undoBtn.isEnabled()) break;
  }
  await expect(undoBtn).toBeEnabled();
  const bestBeforeReload = Number(await bestEl.textContent());
  expect(bestBeforeReload).toBeGreaterThan(0);

  // Restart confirmation AlertDialog traps Tab/Shift+Tab and cancels cleanly on Escape.
  await dialog.getByRole("button", { name: "New game" }).click();
  const alertDialog = page.getByRole("alertdialog");
  await expect(alertDialog).toBeVisible();
  const cancelBtn = alertDialog.getByRole("button", { name: "Cancel" });
  const confirmBtn = alertDialog.getByRole("button", { name: "Confirm new game" });
  await expect(cancelBtn).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(confirmBtn).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancelBtn).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(confirmBtn).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(alertDialog).toHaveCount(0);
  await expect(board).toBeVisible();
  await expect(board).toBeFocused();

  // Confirm restart resets score to 0 while preserving best score.
  await dialog.getByRole("button", { name: "New game" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm new game" }).click();
  await expect(scoreEl).toHaveText("0");
  await expect(bestEl).toHaveText(String(bestBeforeReload));

  // Unconditionally verify best score persists across page reload.
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("main")).not.toBeEmpty();
  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /2048/ }).click();
  await expect(page.getByRole("dialog").getByTestId("best-score-value")).toHaveText(
    String(bestBeforeReload),
  );
});

test("deterministic best score persists across reload and is never lowered by smaller scores", async ({
  page,
}) => {
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, "256");
  }, BEST_SCORE_KEY);

  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByRole("main")).not.toBeEmpty();
  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /2048/ }).click();
  const bestEl = dialog.getByTestId("best-score-value");
  await expect(bestEl).toHaveText("256");

  // Play a few moves (scoring far less than 256) and reload to confirm 256 stays intact.
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowDown");
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("main")).not.toBeEmpty();
  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /2048/ }).click();
  await expect(page.getByRole("dialog").getByTestId("best-score-value")).toHaveText("256");
});

test("keeps board height intact and content scrollable on short 320x400 viewports", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByRole("main")).not.toBeEmpty();
  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /2048/ }).click();

  const board = dialog.getByTestId("game2048-board");
  await expect(board).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  const metrics = await dialog.evaluate((el) => {
    const body = el.querySelector(".game2048-body");
    const wrap = el.querySelector(".game2048-board-wrap");
    const boardEl = el.querySelector(".game2048-board");
    const newGameBtn = el.querySelector('.game2048-actions button[aria-label="New game"]');
    if (!body || !wrap || !boardEl || !newGameBtn) return null;

    body.scrollTop = 0;
    const bodyRect = body.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const boardRect = boardEl.getBoundingClientRect();
    const btnTopRect = newGameBtn.getBoundingClientRect();

    body.scrollTop = body.scrollHeight;
    const scrolledBottom = body.scrollTop;
    const boardBottomRect = boardEl.getBoundingClientRect();

    return {
      wrapHeight: wrapRect.height,
      boardHeight: boardRect.height,
      scrollHeight: body.scrollHeight,
      clientHeight: body.clientHeight,
      btnTopDelta: btnTopRect.top - bodyRect.top,
      boardBottomDelta: boardBottomRect.bottom - bodyRect.bottom,
      scrolledBottom,
    };
  });

  expect(metrics).not.toBeNull();
  expect(metrics.wrapHeight).toBeGreaterThanOrEqual(metrics.boardHeight - 1);
  expect(metrics.btnTopDelta).toBeGreaterThanOrEqual(-1);
  if (metrics.scrollHeight > metrics.clientHeight) {
    expect(metrics.scrolledBottom).toBeGreaterThan(0);
    expect(metrics.boardBottomDelta).toBeLessThanOrEqual(1);
  }
});
