import { test } from "node:test";
import assert from "node:assert/strict";
import { createSurveyStore, SURVEY_GROUPS, NO_DEPARTMENT } from "../public/survey-model.js";
import { useBrowser, openPage, browserAvailable } from "./helpers/browser.js";

test("survey privacy note applies only when a larger group protects a small undisclosed group", () => {
  const store = createSurveyStore();
  const round = store.open();
  for (const g of SURVEY_GROUPS) if (g !== NO_DEPARTMENT) store.seed(round.id, g, 6, {});
  store.seed(round.id, NO_DEPARTMENT, 2, {});
  const hidden = store.report(round.id).groups.filter((g) => g.protectedByNoDepartment);
  assert.equal(hidden.length, 2);
  assert.ok(hidden.every((g) => g.hidden));

  store.seed(round.id, NO_DEPARTMENT, 4, {});
  const report = store.report(round.id);
  assert.ok(report.groups.every((g) => !g.hidden && !g.protectedByNoDepartment));
});

useBrowser();
for (const width of [320, 390]) {
  test("browser: survey privacy note and separated chart labels at " + width + "px", async (t) => {
    if (!browserAvailable()) return t.skip("Chrome is not installed");
    const b = await openPage({ width, height: 844 });
    try {
      const { page } = b;
      await page.locator('[data-role-switch] [data-value="HR"]').click();
      await page.click("#tab-survey");
      await page.click("#survey-view-executive");
      assert.equal(await page.locator("#survey-executive .survey-privacy-note").count(), 1);

      const labels = await page.locator(".survey-chart").evaluate((chart) => {
        const all = [...chart.querySelectorAll("text.chart-label")];
        const y = all.find((e) => e.textContent === "1" && !e.classList.contains("chart-x-label"));
        const x = all.find((e) => e.textContent === "June 2026");
        const a = y.getBoundingClientRect(), b = x.getBoundingClientRect(), c = chart.getBoundingClientRect();
        return {
          gapY: b.top - a.bottom, gapX: b.left - a.right,
          inside: b.bottom <= c.bottom && b.left >= c.left,
        };
      });
      assert.ok(labels.gapY > 0 || labels.gapX > 0, JSON.stringify(labels));
      assert.ok(labels.inside, JSON.stringify(labels));

      const hidden = await page.locator("#survey-executive tr").evaluateAll((rows) =>
        rows.filter((r) => r.textContent.includes("Hidden to protect anonymity"))
          .map((r) => r.getAttribute("data-survey-group")));
      await page.click("#survey-view-department");
      let notes = 0;
      for (const g of hidden) {
        await page.selectOption("#survey-group", g);
        notes += await page.locator("#survey-department-card .survey-privacy-note").count();
      }
      assert.equal(notes, hidden.length);
    } finally { await b.close(); }
  });
}
