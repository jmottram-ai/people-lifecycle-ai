import { test } from "node:test";
import assert from "node:assert/strict";
import { createScheduler, DAY } from "../public/schedule.js";
import { reviewDashboard } from "../public/dashboard-model.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

const team = Array.from({ length: 5 }, (_, i) => ({
  id: "person-" + i, name: "Synthetic Person " + i, firstName: "Person",
  department: "operations", startDate: "", cadence: "annual",
}));

test("on January 3 only the on-time rate determines target status", () => {
  const s = createScheduler({ today: "2027-01-03", custom: true, people: team });
  let d = reviewDashboard(s);
  let g = d.groups.find((x) => x.name === "Operations");
  assert.equal(g.completedEmployees, 0);
  assert.equal(g.onTimeRate, null);
  assert.equal(g.belowTarget, false);
  assert.equal(g.prompt, "");

  s.recordManual("person-0", "annual");
  d = reviewDashboard(s);
  g = d.groups.find((x) => x.name === "Operations");
  assert.equal(g.completedEmployees, 1);
  assert.equal(g.employees, 5);
  assert.equal(g.onTimeRate, null);
  assert.equal(g.belowTarget, false);

  const initial = reviewDashboard(createScheduler({ today: "2027-01-03" }));
  for (const group of initial.groups) {
    const total = group.onTime + group.late + group.overdue;
    assert.equal(group.belowTarget, total > 0 && group.onTime * 100 / total < 90, group.name);
  }
});

test("manual submissions count toward year-to-date completion and reset clears them", () => {
  const s = createScheduler();
  const before = reviewDashboard(s);
  const completed = new Set(before.lists.completed.map((r) => r.employeeId));
  const employee = s.people().find((p) => !completed.has(p.id));
  const id = s.recordManual(employee.id, "annual");
  const after = reviewDashboard(s);
  assert.equal(after.company.completedEmployees, before.company.completedEmployees + 1);
  assert.equal(after.company.completedReviews, before.company.completedReviews + 1);
  assert.equal(after.company.open, before.company.open);
  assert.equal(s.get(id).status, "completed-manual");
  assert.equal(s.get(id).completedAt, s.now());
  s.reset();
  assert.equal(reviewDashboard(s).company.completedEmployees, before.company.completedEmployees);
});

test("an overdue scheduled review puts the on-time rate below target", () => {
  const s = createScheduler({
    today: "2026-12-30", custom: true,
    people: team.map((p, i) => i === 0 ? { ...p, startDate: "2026-10-01" } : p),
  });
  const intro = s.reviews("person-0")[0];
  s.advanceTo(intro.dueAt + DAY);
  const g = reviewDashboard(s).groups.find((x) => x.name === "Operations");
  assert.equal(g.onTimeRate, 0);
  assert.equal(g.belowTarget, true);
});

useBrowser();
test("browser: a manual review submitted by the manager counts on the HR dashboard", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage();
  try {
    const { page } = b;
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    assert.equal(await page.locator("#kpi-strip .value").nth(1).innerText(), "19 of 56");
    assert.match(await page.locator("#kpi-strip .label").nth(1).innerText(), /YTD completion/i);
    assert.equal(await page.locator("#hr-dashboard .department-target").count(), 0);
    const rows = page.locator(".department-row");
    for (let i = 0; i < await rows.count(); i++) {
      const row = rows.nth(i);
      const progress = await row.locator(".department-progress").innerText();
      assert.match(progress, /YTD completion/);
      assert.match(progress, /\d+ of \d+/);
      assert.doesNotMatch(progress, /target/i);
      const timing = await row.locator(".department-timing").innerText();
      const rate = timing.match(/On-time rate: (\d+)%/);
      if (rate) assert.match(timing, Number(rate[1]) < 90 ? /Below target/ : /On target/);
      else assert.doesNotMatch(timing, /Below target|On target/);
    }

    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    await page.getByRole("button", { name: "Load sample completed review" }).click();
    await page.getByRole("button", { name: "Submit to HR", exact: true }).click();
    assert.match(await page.locator("#tool-panel").innerText(), /Receipt HR-2027-0001/);

    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#review-view-dashboard");
    assert.equal(await page.locator("#kpi-strip .value").nth(1).innerText(), "20 of 56");
    await page.click("#dashboard-filter-completed");
    assert.match(await page.locator("#dashboard-list tbody").innerText(), /review \(manual\)/);
    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally { await b.close(); }
});
