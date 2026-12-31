import { test, expect } from "@playwright/test";

test("pricing keeps Free available and shows both Pro prices and renewal terms", async ({
  page,
}) => {
  await page.goto("/pricing");
  const free = page.getByRole("region", { name: "Free", exact: true });
  const monthly = page.getByRole("region", { name: "Pro Monthly", exact: true });
  const yearly = page.getByRole("region", { name: "Pro Yearly", exact: true });
  await expect(free.getByRole("link", { name: "Start practicing" })).toHaveAttribute(
    "href",
    "/practice",
  );
  await expect(monthly.locator("del")).toHaveText("₹99");
  await expect(monthly).toContainText("₹49 / month");
  await expect(monthly).toContainText("Renews monthly");
  await expect(yearly.locator("del")).toHaveText("₹999");
  await expect(yearly).toContainText("₹399 / year");
  await expect(yearly).toContainText("Renews yearly");
  await expect(page.getByRole("button", { name: /Simulate|Preview Pro/ })).toHaveCount(0);
});

test("a guest visit and forged payment search params do not grant Pro", async ({ page }) => {
  await page.goto("/pricing?paid=true&status=active&subscription_id=sub_example");
  await expect(page.getByRole("heading", { name: "Plans and pricing" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your subscription" })).toHaveCount(0);
  await expect(page.getByText("Pro active", { exact: true })).toHaveCount(0);
});
