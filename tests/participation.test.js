import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();

test("browser: HR changes the survey target and previews simulated group reminders", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 390, height: 844 });
  try {
    const { page } = b;
    for (const role of ["Employee", "Manager"]) {
      await page.locator('[data-role-switch] [data-value="' + role + '"]').click();
      await page.click("#tab-survey");
      assert.equal(await page.locator("#survey-view-participation").count(), 0);
    }
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#tab-survey");
    await page.click("#survey-view-participation");
    assert.equal(await page.locator("#participation-rate").innerText(), "79%");
    assert.equal(await page.locator("#participation-count").innerText(), "44 of 56 responded");
    assert.match(await page.locator("#participation-screen").innerText(), /1 point below target/);
    assert.match(await page.locator('[data-participation-group="Marketing & Administration"]').innerText(), /hidden to protect anonymity/);

    await page.fill("#participation-target", "75");
    await page.locator("#participation-target").dispatchEvent("change");
    const positions = await page.locator(".participation-target").evaluateAll((els) => els.map((e) => e.style.left));
    assert.equal(positions.length, 5);
    assert.ok(positions.every((v) => v === "75%"));
    await page.fill("#participation-target", "120");
    await page.locator("#participation-target").dispatchEvent("change");
    assert.match(await page.locator("#participation-target-error").innerText(), /50 to 100/);

    await page.getByRole("button", { name: "Send reminder to Customer Care", exact: true }).click();
    assert.match(await page.locator("#reminder-preview").innerText(), /Simulated reminder · nothing is sent/);
    assert.match(await page.locator("#reminder-preview").innerText(), /To: Customer Care team \(14 people\)/);
    assert.match(await page.locator("#reminder-log").innerText(), /No reminders this session/);
    await page.click("#reminder-cancel");
    assert.equal(await page.locator("#reminder-preview").count(), 0);

    await page.click("#reminder-everyone");
    assert.match(await page.locator("#reminder-preview").innerText(), /Everyone at Northvale Works \(56 people\)/);
    await page.click("#reminder-send");
    assert.match(await page.locator("#reminder-log").innerText(), /Everyone/);
    assert.match(await page.locator("#reminder-log").innerText(), /Simulated/);

    await page.click("#survey-view-take");
    await page.selectOption("#survey-department", "Marketing & Administration");
    await page.click("#survey-sample");
    await page.click("#survey-submit");
    await page.click("#survey-view-participation");
    // Only one small group remains, so another group is hidden to prevent subtraction.
    const visible = await page.locator(".participation-row").allInnerTexts();
    assert.ok(visible.some((text) => text.includes("hidden to protect anonymity")));
    const report = await page.evaluate(async () => {
      const { surveys } = await import("/survey-model.js");
      return surveys.reports()[0];
    });
    const hidden = report.groups.filter((g) => g.hidden);
    assert.ok(hidden.length >= 2);
    assert.ok(hidden.every((g) => g.participation === null && g.overall === null));

    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(await b.context.cookies(), []);
    assert.deepEqual(b.requests.filter((r) => !["GET", "HEAD"].includes(r.method)), []);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});
