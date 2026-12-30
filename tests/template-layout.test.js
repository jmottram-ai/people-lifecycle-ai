import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, openPage, browserAvailable } from "./helpers/browser.js";

useBrowser();
test("browser: template summary values fit their tiles at 320px", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 320, height: 844 });
  try {
    const { page } = b;
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#tab-templates");
    await page.selectOption("#template-select", "survey");
    assert.equal(await page.locator("#kpi-strip .value").first().innerText(), "Engagement survey");
    const tiles = await page.locator("#kpi-strip .kpi").evaluateAll((els) => els.map((e) => {
      const box = e.getBoundingClientRect();
      const value = e.querySelector(".value");
      const range = document.createRange();
      range.selectNodeContents(value);
      const text = range.getBoundingClientRect();
      return { text: value.textContent, fits: text.left >= box.left && text.right <= box.right && text.bottom <= box.bottom };
    }));
    assert.ok(tiles.every((x) => x.fits), JSON.stringify(tiles));
  } finally { await b.close(); }
});
