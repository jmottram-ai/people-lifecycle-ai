import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();

test("browser: anonymous survey, role-based scorecards and versioned trends", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 390, height: 844 });
  try {
    const { page } = b;
    const role = (name) => page.locator('[data-role-switch] [data-value="' + name + '"]').click();
    await role("Employee");
    await page.click("#tab-survey");
    assert.equal(await page.locator("#survey-view-department").count(), 0);
    assert.equal(await page.locator("#survey-view-executive").count(), 0);
    assert.equal(await page.locator("#kpi-strip .value").first().innerText(), "44 of 56");
    await page.click("#survey-submit");
    assert.match(await page.locator("#survey-error").innerText(), /Answer every rating question/);

    await page.selectOption("#survey-department", "Operations");
    await page.locator('.survey-question').first().getByRole("radio", { name: "5 · Strongly agree" }).check({ force: true });
    await page.click("#tab-coaching");
    await page.click("#tab-survey");
    assert.equal(await page.locator("#survey-progress").innerText(), "1 of 11 questions answered");

    await role("HR");
    await page.click("#tab-templates");
    await page.selectOption("#template-select", "survey");
    await page.click("#template-retire-survey-3");
    await page.click("#template-edit-survey-2");
    await page.fill("#template-field-text", "My team receives the training it needs.");
    await page.locator('input[name="template-trend"][value="new"]').check();
    await page.click("#template-save");

    await role("Employee");
    await page.click("#tab-survey");
    assert.match(await page.locator("#survey-form").innerText(), /Template v1/);
    assert.equal(await page.locator(".survey-question").count(), 11);
    await page.click("#survey-sample");
    await page.fill("#survey-comment", "Private synthetic comment that must never appear.");
    await page.click("#survey-submit");
    assert.match(await page.locator("#survey-thanks").innerText(), /Your answers were added to the anonymous totals/);
    assert.equal(await page.locator("#survey-form").count(), 0);
    assert.equal(await page.locator("#kpi-strip .value").first().innerText(), "45 of 56");

    await role("Manager");
    await page.click("#tab-survey");
    await page.click("#survey-view-department");
    assert.equal(await page.inputValue("#survey-group"), "Operations");
    assert.equal(await page.locator("#survey-view-executive").count(), 0);
    assert.match(await page.locator("#survey-department-card").innerText(), /of 18 people/);

    await role("HR");
    await page.click("#tab-survey");
    await page.click("#survey-view-executive");
    assert.match(await page.locator("#survey-score-label").innerText(), /only groups with 5 or more responses/);
    assert.match(await page.locator('[data-survey-group="Prefer not to say"]').innerText(), /Hidden to protect anonymity/);
    assert.doesNotMatch(await page.locator("body").innerText(), /Private synthetic comment/);

    await page.click("#survey-new-round");
    assert.match(await page.locator("#survey-executive").innerText(), /Template v3/);
    assert.equal(await page.locator('[data-trend="survey-3"]').count(), 0);
    await page.click("#survey-seed-round");
    await page.selectOption("#survey-trend", "survey-3");
    assert.match(await page.locator("#survey-trends").innerText(), /This trend ended in Template v2/);
    assert.match(await page.locator("#survey-trends").innerText(), /Survey 1 · Template v1/);
    assert.ok(await page.locator('.chart-marker[data-version="2"]').count() > 0);

    await page.click("#survey-view-take");
    assert.match(await page.locator("#survey-form").innerText(), /Template v3/);
    assert.equal(await page.locator(".survey-question").count(), 10);

    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(await b.context.cookies(), []);
    assert.deepEqual(b.requests.filter((r) => !["GET", "HEAD"].includes(r.method)), []);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});
