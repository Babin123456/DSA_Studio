import { expect, test } from "@playwright/test";

test("a shared lesson search restores controls and results on reload and Back", async ({
  page,
}) => {
  await page.goto("/visualizations?topic=sorting&q=bubble");
  const search = page.getByRole("searchbox", { name: "Find a visualization" });
  const topic = page.getByRole("combobox", { name: "Topic", exact: true });
  const lessons = page.getByRole("list", { name: "Visualization lessons" }).getByRole("heading");
  async function expectBubble() {
    await expect(search).toHaveValue("bubble");
    await expect(topic).toHaveValue("sorting");
    await expect(lessons).toHaveText(["Bubble Sort"]);
  }
  await expectBubble();
  await page.reload();
  await expectBubble();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/visualizations\/?$/);
  await expect(search).toHaveValue("");
  await expect(topic).toHaveValue("");
  await expect(lessons.nth(1)).toBeVisible();
  await page.goBack();
  await expectBubble();
});

test("typing replaces the topic history entry and an invalid topic is discarded", async ({
  page,
}) => {
  await page.goto("/visualizations?topic=unknown");
  const search = page.getByRole("searchbox", { name: "Find a visualization" });
  const topic = page.getByRole("combobox", { name: "Topic", exact: true });
  await expect(topic).toHaveValue("");
  await expect(page).not.toHaveURL(/topic=/);
  await topic.selectOption("sorting");
  await expect(page).toHaveURL(/topic=sorting/);
  await search.pressSequentially("merge");
  await expect(search).toHaveValue("merge");
  await expect(page).toHaveURL(/q=merge/);
  await expect(page.getByRole("heading", { name: "Merge Sort", exact: true })).toBeVisible();
  await page.goBack();
  await expect(topic).toHaveValue("");
  await expect(search).toHaveValue("");
  await search.fill("nothing matches & more");
  await expect(page.getByText("No matching visualizations")).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue("nothing matches & more");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("No matching visualizations")).toHaveCount(0);
});
