import { test, expect } from "@playwright/test";

// A trace can capture the private input and POST body.
test.use({ trace: "off" });

test("invalid coupons leave the checkout total unchanged without suggesting a code", async ({
  page,
}) => {
  await page.goto("/pricing");
  const code = page.getByLabel("Coupon code");
  await expect(code).toHaveAttribute("placeholder", "Enter coupon code");
  const checkout = page.getByRole("button", { name: /Simulate .* checkout/ });
  const original = await checkout.innerText();
  await code.fill("invalid");
  await code.press("Enter");
  await expect(page.getByText("Unknown code. Check your entry.")).toBeVisible();
  await expect(checkout).toHaveText(original);
});

test("a private coupon covers either plan and can be removed", async ({ page }) => {
  const coupon = process.env.TEST_DEMO_COUPON;
  test.skip(!coupon, "Requires the private demo coupon");
  await page.goto("/pricing");
  const code = page.getByLabel("Coupon code");
  await code.fill(coupon);
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(code).toHaveValue("");
  const free = page.getByRole("button", { name: /Simulate .0 checkout/ });
  await expect(free).toBeVisible();
  await page.getByRole("button", { name: "Preview Pro" }).click();
  await expect(free).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(free).toHaveCount(0);
});
