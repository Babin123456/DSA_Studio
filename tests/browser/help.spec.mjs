import { expect, test } from "@playwright/test";

test("help is public, discoverable in workspace navigation, and accessible by keyboard", async ({
  page,
}) => {
  const response = await page.goto("/help");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/help\/?$/);
  await expect(
    page.getByRole("heading", { name: "Help & Contact", exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in / Sign up" })).toBeVisible();

  if ((page.viewportSize()?.width ?? 1024) < 768) {
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
  }
  const workspace = page.getByRole("navigation", { name: "Workspace", exact: true });
  const helpLink = workspace.getByRole("link", { name: "Help & Contact" });
  await expect(helpLink).toBeVisible();
  await helpLink.focus();
  await expect(helpLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/help\/?$/);

  const answer = page.getByText("For example, suppose you complete 20 problems");
  const question = page.getByText("Why didn't restoring Progress bring back my notes or scene?");
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(answer).toBeVisible();

  const github = page.getByRole("link", { name: /Report on GitHub/ });
  const discord = page.getByRole("link", { name: /Ask on Discord/ });
  await expect(github).toHaveAttribute(
    "href",
    "https://github.com/KanishJebaMathewM/DSA_Studio/issues/new",
  );
  await expect(discord).toHaveAttribute("href", "https://discord.gg/7MhyE48Au");
  for (const link of [github, discord]) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener noreferrer/);
  }
});

test("help fits a narrow mobile viewport and explains distinct backups", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/help");
  await expect(page.getByRole("heading", { name: "Backups at a glance" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Progress page" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Notes Library" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Custom scene editor" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
