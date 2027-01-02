import { expect, test } from "@playwright/test";

test("guest can share a Heap Harbor challenge link and open it in a clean context", async ({
  browser,
  page,
}) => {
  await page.addInitScript(() => {
    window.__copiedChallengeUrls = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copiedChallengeUrls.push(text);
        },
      },
    });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/problems?topic=graphs#workspace-anchor", { waitUntil: "networkidle" });

  await page.getByRole("button", { name: "Mini games", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Heap Harbor/ }).click();
  await expect(dialog.getByTestId("heap-harbor")).toBeVisible();

  await dialog.getByRole("tab", { name: "Round 2" }).click();
  await expect(dialog.getByRole("heading", { name: "Clear the channel" })).toBeVisible();

  await dialog.getByTestId("heap-harbor-share").click();
  await expect(dialog.getByTestId("heap-harbor-share-status")).toContainText(/copied/i);
  const sharedUrl = await page.evaluate(() => window.__copiedChallengeUrls.at(-1));
  expect(sharedUrl).toBeTruthy();
  const parsedShared = new URL(sharedUrl);
  expect(parsedShared.pathname).toBe("/");
  expect(parsedShared.hash).toBe("");
  expect(Array.from(parsedShared.searchParams.keys())).toEqual(["arcadeChallenge"]);

  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  await guestPage.goto(sharedUrl, { waitUntil: "networkidle" });
  const guestDialog = guestPage.getByRole("dialog");
  await expect(guestDialog.getByTestId("heap-harbor-shared-banner")).toBeVisible();
  await expect(guestDialog.getByRole("heading", { name: "Clear the channel" })).toBeVisible();
  await expect(guestDialog.getByTestId("heap-harbor")).toHaveAttribute("data-heap", "1,3,2,7,4");
  await guestContext.close();
});

test("closing an invalid challenge preserves router search state across in-app navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/problems?topic=graphs&arcadeChallenge=corrupt-link", {
    waitUntil: "networkidle",
  });

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("arcade-challenge-recovery")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect.poll(() => new URL(page.url()).search).toBe("?topic=graphs");

  // Perform an in-app navigation that merges with router search state and verify topic stays while arcadeChallenge remains cleared.
  await page.getByRole("combobox", { name: "Difficulty" }).selectOption("Easy");

  await expect
    .poll(() => {
      const params = new URL(page.url()).searchParams;
      return `${params.get("topic")}|${params.get("difficulty")}|${params.has("arcadeChallenge")}`;
    })
    .toBe("graphs|Easy|false");

  await page.getByRole("link", { name: "Browse topic tracks" }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await page.goBack();
  await expect
    .poll(() => {
      const params = new URL(page.url()).searchParams;
      return `${params.get("topic")}|${params.get("difficulty")}|${params.has("arcadeChallenge")}`;
    })
    .toBe("graphs|Easy|false");
});
