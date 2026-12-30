import { test } from "node:test";
import assert from "node:assert/strict";
import { createScheduler, DAY } from "../public/schedule.js";
import { reviewDashboard } from "../public/dashboard-model.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

const team = Array.from({ length: 5 }, (_, i) => ({
  id: "person-" + i, name: "Synthetic Person " + i, firstName: "Person",
  department: "operations", startDate: i === 0 ? "2026-10-01" : "", cadence: "semiannual",
}));
const make = () => createScheduler({ today: "2026-12-30", custom: true, people: team });

test("manual reviews enter the on-time rate only when linked and submitted by the due date", () => {
  const s = make();
  const intro = s.reviews("person-0").find((r) => r.opened);
  assert.ok(intro);
  s.advanceTo(intro.dueAt);
  const id = s.recordManual("person-0", "semiannual");
  assert.equal(s.get(id).scheduledReviewId, intro.id);
  let d = reviewDashboard(s);
  assert.equal(d.company.onTime, 1);
  assert.equal(d.company.onTimeRate, 100);

  // A second manual review cannot reuse the same scheduled review.
  const duplicate = s.recordManual("person-0", "semiannual");
  assert.equal(s.get(duplicate).scheduledReviewId, null);
  const unmatched = s.recordManual("person-1", "annual");
  assert.equal(s.get(unmatched).scheduledReviewId, null);
  d = reviewDashboard(s);
  assert.equal(d.company.completedEmployees, 2);
  assert.equal(d.company.completedReviews, 3);
  assert.equal(d.company.onTime, 1);
  assert.equal(d.company.late, 0);
  assert.equal(d.company.onTimeRate, 100);

  const late = make();
  const lateIntro = late.reviews("person-0").find((r) => r.opened);
  late.advanceTo(lateIntro.dueAt + DAY);
  const lateId = late.recordManual("person-0", "semiannual");
  assert.equal(late.get(lateId).scheduledReviewId, lateIntro.id);
  d = reviewDashboard(late);
  assert.equal(d.company.completedEmployees, 1);
  assert.equal(d.company.completedReviews, 1);
  assert.equal(d.company.onTime, 0);
  assert.equal(d.company.late, 0);

  const unlinked = make();
  unlinked.advanceTo(Date.parse("2027-01-03T09:00:00Z"));
  unlinked.recordManual("person-1", "annual");
  d = reviewDashboard(unlinked);
  assert.equal(d.company.completedEmployees, 1);
  assert.equal(d.company.onTimeRate, null);
});

useBrowser();
test("browser: HR record actions are at least 44px at 768px and the survey note is updated", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 768, height: 1024 });
  try {
    const { page } = b;
    await page.getByRole("button", { name: "Load sample completed review", exact: true }).click();
    await page.getByRole("button", { name: "Submit to HR", exact: true }).click();
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    if (!(await page.locator("#hr-inbox").evaluate((e) => e.open))) await page.locator("#hr-inbox-summary").click();
    const check = async (locator) => {
      assert.ok(await locator.isVisible());
      const box = await locator.boundingBox();
      assert.ok(box.height >= 44 && box.width >= 44, JSON.stringify(box));
    };
    const inbox = page.locator("#hr-inbox");
    await check(inbox.getByRole("button", { name: "View HR-2027-0001", exact: true }));
    await check(inbox.getByRole("button", { name: "Download PDF HR-2027-0001", exact: true }));
    await inbox.getByRole("button", { name: "View HR-2027-0001", exact: true }).click();
    const record = page.locator("#record-view");
    await check(record.getByRole("button", { name: "Download PDF", exact: true }));
    await check(record.getByRole("button", { name: "Close", exact: true }));
    await record.getByRole("button", { name: "Close", exact: true }).click();

    await page.click("#tab-survey");
    await page.click("#survey-view-executive");
    const note = page.locator(".survey-privacy-note");
    assert.ok(await note.count() > 0);
    assert.equal((await note.first().innerText()).trim(), "Some results are hidden to protect small groups.");
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally { await b.close(); }
});
