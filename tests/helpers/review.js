import assert from "node:assert/strict";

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

