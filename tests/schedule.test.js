import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateSchedule, createScheduler, addMonths, addDays, dateOf, DAY, HOUR } from "../public/schedule.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";
import { completeReview } from "./helpers/review.js";

const people = (startDate, cadence = "quarterly") => [
  { id: "jordan-pike", name: "Jordan Pike", firstName: "Jordan", department: "operations", startDate, cadence },
];
const iso = (t) => new Date(t).toISOString();

test("introductory and regular reviews follow each cadence", () => {
  for (const [cadence, months] of [["quarterly", 3], ["semiannual", 6], ["annual", 12]]) {
    const start = "2027-01-10";
    const list = calculateSchedule(start, cadence, "2029-02-01");
    assert.equal(list[0].kind, "intro");
    assert.equal(dateOf(list[0].opensAt), addDays(start, 90));
    assert.equal(list[0].dueAt - list[0].opensAt, 14 * DAY);
    const expected = [];
    for (let n = 1; n <= 24; n++) {
      const due = addMonths(start, n * months);
      if (Date.parse(due) > Date.parse("2029-03-01")) break;
      if (addDays(due, -14) > addDays(start, 90) && addDays(due, -14) <= "2029-02-01") expected.push(due);
    }
    assert.deepEqual(list.slice(1).map((r) => dateOf(r.dueAt)), expected);
    for (const r of list) assert.equal(r.dueAt - r.opensAt, 14 * DAY);
  }
});

test("month-end and leap-day start dates do not drift", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2027-01-31", 3), "2027-04-30");
  assert.equal(addMonths("2027-08-31", 6), "2028-02-29");

  const annual = calculateSchedule("2024-02-29", "annual", "2028-03-01").filter((r) => r.kind === "regular");
  assert.deepEqual(annual.map((r) => dateOf(r.dueAt)), ["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);

  const quarter = calculateSchedule("2026-08-31", "quarterly", "2027-09-01").filter((r) => r.kind === "regular");
  assert.deepEqual(quarter.map((r) => dateOf(r.dueAt)), ["2027-02-28", "2027-05-31", "2027-08-31"]);

  const half = calculateSchedule("2026-08-31", "semiannual", "2027-09-01").filter((r) => r.kind === "regular");
  assert.deepEqual(half.map((r) => dateOf(r.dueAt)), ["2027-02-28", "2027-08-31"]);
});

test("opening notices reach employee and manager; reminders fire once at 72, 48 and 24 hours", () => {
  const s = createScheduler({ custom: true, people: people("2026-10-08") });
  const r = s.reviews()[0];
  assert.equal(r.status, "upcoming");
  s.advanceTo(r.opensAt - 1);
  assert.equal(s.notices().length, 0);
  s.advanceTo(r.opensAt);
  assert.deepEqual(s.notices().map((n) => n.recipient).sort(), ["manager", "self"]);

  for (const hours of [72, 48, 24]) {
    const time = r.dueAt - hours * HOUR;
    s.advanceTo(time - 1);
    assert.equal(s.notices().filter((n) => n.type === "reminder-" + hours).length, 0);
    s.advanceTo(time);
    s.advanceTo(time);
    const sent = s.notices().filter((n) => n.type === "reminder-" + hours);
    assert.equal(sent.length, 2);
    assert.ok(sent.every((n) => n.time === time));
  }
  assert.equal(s.get(r.id).status, "open");
  s.advanceTo(r.dueAt + 1);
  assert.equal(s.get(r.id).status, "overdue");
  assert.equal(s.notices().filter((n) => n.type === "overdue" && n.recipient === "hr").length, 1);
  s.advanceTo(r.dueAt + 100 * DAY);
  assert.equal(s.get(r.id).status, "overdue", "overdue reviews never close automatically");
});

test("reminders stop separately for each person who has submitted", () => {
  const s = createScheduler({ custom: true, people: people("2026-10-08") });
  const r = s.reviews()[0];
  s.advanceTo(r.dueAt - 72 * HOUR);
  s.markSide(r.id, "self", true);
  s.advanceTo(r.dueAt - 48 * HOUR);
  s.complete(r.id);
  s.advanceTo(r.dueAt + DAY);
  const list = s.notices().filter((n) => n.reviewId === r.id);
  assert.equal(list.filter((n) => n.type.startsWith("reminder-") && n.recipient === "self").length, 1);
  assert.equal(list.filter((n) => n.type.startsWith("reminder-") && n.recipient === "manager").length, 2);
  assert.equal(list.filter((n) => n.type === "overdue").length, 0);
  assert.equal(s.get(r.id).status, "completed");
});

test("editing a start date changes only unopened reviews and never repeats sent notices", () => {
  const s = createScheduler({ custom: true, people: people("2026-10-08") });
  const first = s.reviews()[0];
  s.advanceTo(first.dueAt - 72 * HOUR);
  const before = s.notices();
  const opened = s.get(first.id);

  assert.throws(() => s.setEmployee("jordan-pike", { startDate: "2026-11-01", cadence: "quarterly" }, "Manager"), /Only HR/);
  assert.throws(() => s.setEmployee("jordan-pike", { startDate: "2027-02-30", cadence: "quarterly" }, "HR"), /valid start date/);

  s.setEmployee("jordan-pike", { startDate: "2026-11-20", cadence: "quarterly" }, "HR");
  assert.deepEqual(s.get(first.id), opened);
  assert.deepEqual(s.notices(), before);
  const future = s.reviews().filter((r) => !r.opened);
  assert.ok(future.length > 0);
  assert.equal(dateOf(future[0].dueAt), "2027-05-20");

  // Restore the original date: the already opened review is not recreated.
  s.setEmployee("jordan-pike", { startDate: "2026-10-08", cadence: "quarterly" }, "HR");
  s.advanceTo(first.dueAt + DAY);
  const all = s.notices();
  for (const n of before) assert.equal(all.filter((x) => x.key === n.key).length, 1);
  assert.equal(new Set(all.map((n) => n.key)).size, all.length);
  assert.equal(all.filter((n) => n.reviewId === first.id && n.type === "opened").length, 2);
  assert.equal(s.reviews().filter((r) => r.kind === "intro").length, 1);
  assert.ok(s.people()[0].startDate === "2026-10-08");
  assert.equal(iso(s.get(first.id).dueAt), iso(first.dueAt));
});

useBrowser();

test("browser: HR enters a start date, advances the clock, and employee and manager complete the scheduled review", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 390, height: 844 });
  try {
    const { page } = b;
    const p = page.locator("#tool-panel");
    await page.waitForLoadState("networkidle");
    const initialRequests = b.requests.length;

    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#review-view-schedule");
    await page.selectOption("#schedule-employee", "chris-bell");
    assert.match(await p.innerText(), /No start date has been entered/);
    await page.fill("#schedule-start-date", "2026-10-10");
    await page.selectOption("#schedule-cadence", "quarterly");
    await p.getByRole("button", { name: "Add start date" }).click();
    assert.match(await p.locator("#employee-schedule").innerText(), /90-day introductory review/);

    await page.click("#play-schedule");
    await page.waitForFunction(() => document.querySelectorAll('[data-status="open"]').length > 0);
    await page.click("#play-schedule");

    await page.selectOption("#schedule-employee", "jordan-pike");
    await page.click("#skip-ahead");
    // Jordan and Chris are independent. Open Jordan's review, whichever day the clock has reached.
    let jordan = p.locator('.schedule-review[data-status="open"]').filter({ hasText: "Annual review" });
    for (let i = 0; i < 10 && await jordan.count() === 0; i++) {
      await page.click("#skip-ahead");
      jordan = p.locator('.schedule-review[data-status="open"]').filter({ hasText: "Annual review" });
    }
    assert.equal(await jordan.count(), 1);

    await page.locator('[data-role-switch] [data-value="Employee"]').click();
    await page.click("#review-view-schedule");
    assert.equal(await page.locator("#schedule-start-date").count(), 0);
    assert.match(await page.locator("#review-notifications").innerText(), /Simulated, nothing is sent/);
    assert.doesNotMatch(await page.locator("#review-notifications").innerText(), /Chris Bell/);
    await p.locator('.schedule-review[data-status="open"], .schedule-review[data-status="overdue"]')
      .filter({ hasText: "Annual review" }).getByRole("button", { name: "Open self-review" }).click();
    await completeReview(page, "4 · Often", "Scheduled self comment");
    await p.getByRole("button", { name: "Finish self-review" }).click();

    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    await page.click("#review-view-schedule");
    await page.selectOption("#schedule-employee", "jordan-pike");
    await p.locator('.schedule-review[data-status="open"], .schedule-review[data-status="overdue"]')
      .filter({ hasText: "Annual review" }).getByRole("button", { name: /^Open Annual review/ }).click();
    await completeReview(page, "4 · Often", "Scheduled manager comment");
    await p.getByRole("button", { name: "Finish manager review" }).click();
    await p.getByRole("button", { name: "Open side-by-side" }).click();
    await p.getByRole("button", { name: "Submit to HR", exact: true }).click();
    assert.match(await p.innerText(), /Receipt HR-2027-0001/);

    await page.click("#review-view-schedule");
    await page.locator(".schedule-history summary").click();
    assert.match(await page.locator(".schedule-history").innerText(), /Jan 19, 2027/);

    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    const extra = b.requests.slice(initialRequests);
    assert.deepEqual(extra.filter((r) => r.method !== "GET" || !r.url.startsWith(b.base)), []);
    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    await page.click("#review-view-schedule");
    assert.match(await page.locator("#sim-clock").innerText(), /Jan 3, 2027/);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});

test("HR adding a start date opens a currently active introductory review and sends its notices", () => {
  const s = createScheduler();
  s.setEmployee("chris-bell", { startDate: "2026-10-01", cadence: "semiannual" }, "HR");
  const intro = s.reviews("chris-bell").filter((r) => r.kind === "intro");
  assert.equal(intro.length, 1);
  assert.equal(dateOf(intro[0].opensAt), "2026-12-30");
  assert.equal(dateOf(intro[0].dueAt), "2027-01-13");
  assert.equal(intro[0].status, "open");
  const notices = s.notices().filter((n) => n.reviewId === intro[0].id);
  assert.deepEqual(notices.map((n) => [n.type, n.recipient]).sort(), [["opened", "manager"], ["opened", "self"]]);
  assert.ok(notices.every((n) => n.time === s.now()));

  s.setEmployee("chris-bell", { startDate: "2026-10-02", cadence: "annual" }, "HR");
  assert.equal(s.reviews("chris-bell").filter((r) => r.kind === "intro").length, 1);
  assert.equal(s.notices().filter((n) => n.reviewId === intro[0].id).length, 2);

  const past = createScheduler();
  past.setEmployee("chris-bell", { startDate: "2025-10-01", cadence: "annual" }, "HR");
  assert.equal(past.reviews("chris-bell").some((r) => r.kind === "intro"), false);
});

test("browser: saving Chris Bell's start date shows the open introductory review and notices", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage();
  try {
    const { page } = b;
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#review-view-schedule");
    await page.selectOption("#schedule-employee", "chris-bell");
    await page.fill("#schedule-start-date", "2026-10-01");
    await page.locator("#tool-panel").getByRole("button", { name: "Add start date" }).click();
    const intro = page.locator('#employee-schedule .schedule-review[data-status="open"]');
    assert.equal(await intro.count(), 1);
    assert.match(await intro.innerText(), /90-day introductory review/);
    assert.match(await intro.innerText(), /Dec 30, 2026/);
    assert.match(await intro.innerText(), /Jan 13, 2027/);
    assert.match(await page.locator("#review-notifications").innerText(), /90-day introductory review is open/);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally { await b.close(); }
});
