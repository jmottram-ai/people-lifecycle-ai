import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleRequest } from "../src/api.js";
import { env } from "./helpers/assets.js";
import { useBrowser, openPage, browserAvailable } from "./helpers/browser.js";

test("How this works points to an existing README section", async () => {
  const html = await (await handleRequest(new Request("https://people.jmottram-ai.com/"), env)).text();
  assert.ok(html.includes('href="https://github.com/jmottram-ai/people-lifecycle-ai#how-this-works">How this works</a>'));
  assert.match(readFileSync(new URL("../README.md", import.meta.url), "utf8"), /^## How this works$/m);
});

useBrowser();
for (const width of [320, 360, 390, 768]) {
  test("browser: initial summary layout is stable at " + width + "px", async (t) => {
    if (!browserAvailable()) return t.skip("Chrome is not installed");
    const b = await openPage({ width });
    try {
      await b.context.addInitScript(() => {
        window.__layoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__layoutShift += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await b.page.reload();
      await b.page.waitForSelector("#tool-panel > *");
      await b.page.waitForTimeout(150);
      const result = await b.page.evaluate(() => ({
        cls: window.__layoutShift,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        suite: [...document.querySelectorAll(".suite-item")].map((e) => ({
          text: e.textContent, width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height,
          clipped: e.scrollWidth > e.clientWidth + 1,
        })),
      }));
      assert.ok(result.cls < 0.1, "cumulative layout shift: " + result.cls);
      assert.equal(result.overflow, false);
      assert.deepEqual(result.suite.map((s) => s.text), ["Field Sales", "Service Coordinator", "Inventory", "Engagement", "Marketing"]);
      for (const s of result.suite) {
        assert.equal(s.clipped, false, s.text);
        assert.ok(s.width >= 43.5 && s.height >= 43.5, JSON.stringify(s));
      }
    } finally { await b.close(); }
  });
}
