import { expect, test, type Page } from "@playwright/test";
import { UNIQUE_PROBLEM_IDS } from "../../src/data/problems";

async function seedBookmarks(page: Page, problemIds: string[]) {
  await page.addInitScript((ids) => {
    localStorage.setItem(
      "dsa-sheet-progress-v1",
      JSON.stringify(Object.fromEntries(ids.map((id) => [id, { bookmarked: true }]))),
    );
  }, problemIds);
}

test("picking an unsolved problem preserves the filtered results page", async ({ page }) => {
  await seedBookmarks(page, UNIQUE_PROBLEM_IDS);
  const filters = {
    q: "array",
    status: "bookmarked",
    platform: "LeetCode",
    sort: "title",
    page: "2",
  };
  await page.goto("/problems?" + new URLSearchParams(filters));
  const pageTwo = page.getByText(/^Showing 21–/);
  await expect(pageTwo).toBeVisible();
  await page.getByRole("button", { name: "Pick an unsolved problem" }).click();
  await page.getByRole("link", { name: "Back to results" }).click();
  await expect(pageTwo).toBeVisible();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual(filters);
});

test("removing a bookmark while viewing a pick returns to the last remaining page", async ({
  page,
}) => {
  await seedBookmarks(page, UNIQUE_PROBLEM_IDS.slice(0, 21));
  await page.goto("/problems?status=bookmarked&page=2");
  await expect(page.getByText("Showing 21–21 of 21 problems")).toBeVisible();
  await page.getByRole("button", { name: "Pick an unsolved problem" }).click();
  const back = page.getByRole("link", { name: "Back to results" });
  await expect(back).toHaveAttribute("href", /page=2/);
  await page.getByRole("button", { name: /^Bookmark /, pressed: true }).click();
  await expect(back).not.toHaveAttribute("href", /page=/);
  await back.click();
  await expect(page.getByText("Showing 1–20 of 20 problems")).toBeVisible();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ status: "bookmarked" });
});
