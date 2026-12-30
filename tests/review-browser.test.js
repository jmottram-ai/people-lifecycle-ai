import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();

export async function completeReview(page, rating = "4 · Often", comment = "") {
  const panel = page.locator("#tool-panel");
  for (let i = 0; i < 13; i++) {
    assert.equal(await panel.locator("#progress-count").textContent(), (i + 1) + " of 16 steps");
    assert.equal(await panel.locator("#review-next").isDisabled(), true);
    await panel.getByRole("radio", { name: rating, exact: true }).check({ force: true });
    if (i === 0 && comment) await panel.locator("#review-comment").fill(comment);
    await panel.locator("#review-next").click();
  }
  await panel.locator("#review-next").click();
  await panel.locator("#review-next").click();
}

test("browser: keyboard ratings, separate drafts, roles and finishing a review", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 390, height: 844 });
  try {
    const { page } = b;
    const p = page.locator("#tool-panel");
    await page.click("#cycle-quarterly");
    assert.match(await p.innerText(), /Q4 2026/);
    await page.click("#cycle-annual");
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "screen-title");

    await p.getByRole("radio", { name: "1 · Rarely", exact: true }).focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    assert.equal(await p.getByRole("radio", { name: "2 · Sometimes", exact: true }).isChecked(), true);
    await p.locator("#review-comment").fill("Manager draft example");
    await p.locator("#review-next").click();
    await p.getByRole("button", { name: "Back", exact: true }).click();
    assert.equal(await p.locator("#review-comment").inputValue(), "Manager draft example");

    await page.click("#tab-coaching");
    await page.click("#tab-reviews");
    assert.equal(await p.locator("#review-comment").inputValue(), "Manager draft example");

    await page.locator('[data-role-switch] [data-value="Employee"]').click();
    assert.equal(await p.locator("#employee-select").count(), 0);
    assert.equal(await p.locator("#mode-manager").count(), 0);
    assert.doesNotMatch(await p.innerText(), /Manager draft example|Manager review:/);
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    assert.equal(await p.locator("#review-comment").inputValue(), "");
    await completeReview(page, "3 · Usually", "Employee draft example");
    await p.getByRole("button", { name: "Edit question 1", exact: true }).click();
    assert.equal(await p.locator("#review-comment").inputValue(), "Employee draft example");
    await p.getByRole("button", { name: "Return to review & finish" }).click();
    await p.getByRole("button", { name: "Finish self-review" }).click();
    assert.match(await p.innerText(), /Self-review: complete/);

    await page.locator('[data-role-switch] [data-value="HR"]').click();
    assert.equal(await p.locator("textarea").count(), 0);
    await p.getByRole("button", { name: "View self-review", exact: true }).click();
    assert.match(await p.innerText(), /Employee draft example/);
    assert.equal(await p.locator("textarea").count(), 0);
    assert.equal(await p.getByRole("button", { name: /^Edit/ }).count(), 0);

    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    await p.getByRole("button", { name: "Back to setup" }).click();
    assert.match(await p.innerText(), /Manager review: in progress/);
    await page.selectOption("#employee-select", "avery-quinn");
    assert.match(await p.innerText(), /Manager review: not started/);
    await page.selectOption("#employee-select", "jordan-pike");
    assert.match(await p.innerText(), /Manager review: in progress/);

    await p.getByRole("button", { name: "Load sample completed review" }).click();
    await p.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.match(await p.innerText(), /Manager review: in progress/);
    await p.getByRole("button", { name: "Load sample completed review" }).click();
    await p.getByRole("button", { name: "Replace with sample" }).click();
    assert.match(await p.innerText(), /Side-by-side review/);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});
