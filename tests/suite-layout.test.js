import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();
for (const width of [320, 359, 360, 379, 380, 390, 399, 1440]) {
  test("browser: suite bar matches the shared layout at " + width + "px", async (t) => {
    if (!browserAvailable()) return t.skip("Chrome is not installed");
    const b = await openPage({ width });
    try {
      const result = await b.page.evaluate(() => {
        const bar = document.querySelector(".suite-bar");
        const br = bar.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          bar: { left: br.left, top: br.top, right: br.right, width: br.width },
          items: [...bar.querySelectorAll(".suite-item")].map((e) => {
            const r = e.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(e);
            const text = range.getBoundingClientRect();
            const style = getComputedStyle(e);
            return {
              label: e.textContent.trim(), x: r.left - br.left, y: r.top - br.top,
              width: r.width, height: r.height, right: r.right,
              cellX: e.parentElement.getBoundingClientRect().left - br.left,
              cellWidth: e.parentElement.getBoundingClientRect().width,
              font: parseFloat(style.fontSize),
              textFits: text.left >= r.left - 0.5 && text.right <= r.right + 0.5,
            };
          }),
        };
      });
      assert.equal(result.overflow, false);
      assert.deepEqual(result.items.map((i) => i.label), ["Field Sales", "Service Coordinator", "Inventory", "Engagement", "Marketing"]);
      for (const i of result.items) {
        assert.ok(i.font >= 11, JSON.stringify(i));
        assert.ok(i.textFits, JSON.stringify(i));
        if (width <= 820) {
          assert.ok(i.width >= 44 && i.height >= 44, JSON.stringify(i));
          assert.equal(i.font, width <= 359 ? 11 : 12, JSON.stringify(i));
        }
        assert.ok(i.x >= -0.5 && i.right <= width + 0.5, JSON.stringify(i));
      }
      const rows = new Set(result.items.map((i) => Math.round(i.y)));
      assert.equal(rows.size, width <= 379 ? 2 : 1, JSON.stringify(result.items));
      if (width <= 379) {
        const shares = [6, 9, 5, 10, 10];
        result.items.forEach((i, n) => {
          const before = n < 3 ? shares.slice(0, n).reduce((a, b) => a + b, 0) : (n - 3) * 10;
          assert.ok(Math.abs(i.cellWidth - result.bar.width * shares[n] / 20) < 1, JSON.stringify(i));
          assert.ok(Math.abs(i.cellX - result.bar.width * before / 20) < 1, JSON.stringify(i));
        });
        for (let n = 1; n < 3; n++) assert.equal(result.items[n].y, result.items[0].y);
        assert.equal(result.items[3].y, result.items[4].y);
        assert.ok(result.items[3].y > result.items[0].y);
      }
      assert.deepEqual(relevantErrors(b.errors), []);
    } finally { await b.close(); }
  });
}
