import { test } from "node:test";
import assert from "node:assert/strict";
import { createScheduler, DAY } from "../public/schedule.js";
import { reviewDashboard } from "../public/dashboard-model.js";
import { SCHEDULE_CONFIG } from "../public/schedule-config.js";
import { EMPLOYEES } from "../public/data.js";
import { createMemorySession } from "../public/memory.js";
import { sampleReview } from "../public/review-model.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

test("dashboard counts match the review list and departments add up to the company", () => {
  const s = createScheduler();
  for (const jump of [0, 12, 30]) {
    s.advanceTo(s.now() + jump * DAY);
    const d = reviewDashboard(s);
    const all = s.reviews();
    assert.equal(d.company.open, all.filter((r) => ["open", "overdue"].includes(r.status)).length);
    assert.equal(d.company.overdue, all.filter((r) => r.status === "overdue").length);
    assert.equal(d.company.employees, 56);
    for (const key of ["open", "overdue", "upcoming", "completed"]) {
      assert.equal(d.lists[key].length, key === "completed" ? d.company.completedReviews : d.company[key]);
    }
    for (const key of Object.keys(d.company)) {
      if (["completionRate", "onTimeRate"].includes(key)) continue;
      assert.equal(d.groups.reduce((n, g) => n + g[key], 0), d.company[key], key);
    }
    assert.deepEqual(d.groups.map((g) => g.completionRate), [...d.groups.map((g) => g.completionRate)].sort((a, b) => a - b));
    assert.ok(d.groups.every((g) => g.employees >= 5));
    assert.equal(d.groups.find((g) => g.name === "Marketing & Administration").employees, 7);
    assert.equal(d.target, SCHEDULE_CONFIG.onTimeTarget);
    assert.equal(d.target, 90);
    for (const g of d.groups) {
      for (const e of EMPLOYEES) assert.equal(g.prompt.includes(e.name), false);
      assert.equal(g.onTime + g.late, g.completedReviews);
    }
  }
});

test("dashboard changes when the clock opens reviews and visit submissions complete them", () => {
  const s = createScheduler();
  const p = s.person("jordan-pike");
  const r = s.reviews(p.id).find((x) => x.status === "upcoming");
  const before = reviewDashboard(s);
  s.advanceTo(r.opensAt);
  const opened = reviewDashboard(s);
  assert.ok(opened.lists.open.some((x) => x.id === r.id));
  assert.ok(before.lists.upcoming.some((x) => x.id === r.id));

  const e = EMPLOYEES.find((x) => x.id === p.id);
  const memory = createMemorySession();
  memory.onReviewChange((event) => { if (event.type === "submitted") s.complete(r.id); });
  memory.saveReview(e.id, "annual", "self", sampleReview(e, "annual", "self"));
  memory.saveReview(e.id, "annual", "manager", sampleReview(e, "annual", "manager"));
  memory.submitReview(e.id, "annual", { employee: e.name }, { buildPdf: () => new Uint8Array([1]) });
  const after = reviewDashboard(s);
  assert.equal(after.company.open, opened.company.open - 1);
  assert.equal(after.company.completedEmployees, opened.company.completedEmployees + 1);
  assert.equal(after.company.onTime, opened.company.onTime + 1);

  const overdue = reviewDashboard(s).lists.overdue[0];
  if (overdue) {
    const prior = reviewDashboard(s);
    s.complete(overdue.id);
    const next = reviewDashboard(s);
    assert.equal(next.company.overdue, prior.company.overdue - 1);
    assert.equal(next.company.late, prior.company.late + 1);
  }
});

useBrowser();
test("browser: HR lands on the dashboard and sees a submission made during the visit", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage();
  try {
    const { page } = b;
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    assert.equal(await page.locator("#hr-dashboard").count(), 1);
    assert.equal(await page.locator(".department-row").count(), 5);
    for (const [key, index] of [["open", 0], ["completed", 1], ["upcoming", 2]]) {
      const count = Number((await page.locator("#dashboard-filter-" + key).innerText()).split("·").pop());
      const tile = (await page.locator("#kpi-strip .value").nth(index).innerText());
      assert.equal(Number(tile.split(" ")[0]), count);
    }
    const initialCompleted = Number((await page.locator("#kpi-strip .value").nth(1).innerText()).split(" ")[0]);

    await page.click("#review-view-schedule");
    await page.selectOption("#schedule-employee", "jordan-pike");
    await page.click("#skip-ahead");
    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    await page.click("#review-view-schedule");
    await page.locator('.schedule-review[data-status="open"]').first().getByRole("button", { name: /^Open Annual review/ }).click();
    await page.getByRole("button", { name: "Back to setup", exact: true }).click();
    await page.getByRole("button", { name: "Load sample completed review" }).click();
    await page.getByRole("button", { name: "Replace with sample" }).click();
    await page.getByRole("button", { name: "Submit to HR", exact: true }).click();

    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#review-view-dashboard");
    assert.equal(Number((await page.locator("#kpi-strip .value").nth(1).innerText()).split(" ")[0]), initialCompleted + 1);
    await page.click("#dashboard-filter-completed");
    assert.match(await page.locator("#dashboard-list tbody tr").first().innerText(), /Jordan Pike/);

    for (const role of ["Employee", "Manager"]) {
      await page.locator('[data-role-switch] [data-value="' + role + '"]').click();
      assert.equal(await page.locator("#hr-dashboard").count(), 0);
      assert.equal(await page.locator("#review-view-dashboard").count(), 0);
    }
    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally { await b.close(); }
});
