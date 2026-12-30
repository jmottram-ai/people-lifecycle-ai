import { test } from "node:test";
import assert from "node:assert/strict";
import { newCoaching, followUpDate, validateCoaching, checkTone, coachingDocument } from "../public/coaching-model.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();

test("coaching validates required fields and follow-up dates and checks tone", () => {
  const d = newCoaching("jordan-pike");
  assert.deepEqual(Object.keys(validateCoaching(d)).sort(), ["notes", "type"]);
  Object.assign(d, { type: "Concern", notes: "You are always late and careless." });
  assert.deepEqual(validateCoaching(d), {});
  assert.deepEqual(checkTone(d.notes).map((f) => f.phrase.toLowerCase()), ["always", "careless"]);
  assert.deepEqual(checkTone("The report arrived on Tuesday."), []);
  d.date = "2028-02-25";
  d.followUpChoice = "7";
  assert.equal(followUpDate(d), "2028-03-03");
  d.followUpChoice = "custom";
  d.customDate = d.date;
  assert.ok(validateCoaching(d).followUp);
  d.customDate = "2028-02-29";
  assert.deepEqual(validateCoaching(d), {});
  d.notes = "x".repeat(2001);
  assert.ok(validateCoaching(d).notes);
  d.notes = "Synthetic notes";
  assert.match(JSON.stringify(coachingDocument(d, true)), /yes \(simulated\)/);
  assert.match(JSON.stringify(coachingDocument(d, false)), /Copy sent to employee/);
});

test("browser: coaching keeps separate drafts and submits both delivery choices without storage", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 390, height: 844 });
  try {
    const { page, context } = b;
    await page.click("#tab-coaching");
    await page.click("#coaching-submit");
    assert.match(await page.locator('#coaching-form [role="alert"]').innerText(), /Choose Compliment or Concern/);

    await page.selectOption("#coaching-employee", "jordan-pike");
    await page.click("#coaching-type-concern");
    await page.fill("#coaching-notes", "Jordan is always late with weekly updates.");
    await page.click("#coaching-check-tone");
    assert.match(await page.locator("#coaching-tone").innerText(), /Suggestion · review before using/);
    assert.match(await page.locator("#coaching-tone").innerText(), /always/);
    assert.equal(await page.inputValue("#coaching-notes"), "Jordan is always late with weekly updates.");

    await page.fill("#coaching-nextStep", "Review the next weekly update together.");
    await page.selectOption("#coaching-followUp", "14");
    assert.equal(await page.locator("#coaching-followup-hint").innerText(), "Follow-up on Jan 17, 2027");

    await page.selectOption("#coaching-employee", "avery-quinn");
    assert.equal(await page.inputValue("#coaching-notes"), "");
    await page.click("#coaching-type-compliment");
    await page.fill("#coaching-notes", "Avery helped a colleague prepare for a presentation.");
    await page.selectOption("#coaching-employee", "jordan-pike");
    assert.equal(await page.inputValue("#coaching-notes"), "Jordan is always late with weekly updates.");

    await page.click("#tab-reviews");
    await page.click("#tab-coaching");
    assert.equal(await page.inputValue("#coaching-nextStep"), "Review the next weekly update together.");

    await page.click("#coaching-submit-send");
    assert.match(await page.locator("#submission-receipt").innerText(), /Sent to HR records \(stand-in\). Receipt HR-2027-0001/);
    assert.match(await page.locator("#employee-copy").innerText(), /Simulated · nothing was emailed/);
    assert.match(await page.locator("#employee-copy").innerText(), /Jan 17, 2027/);
    assert.equal(await page.inputValue("#coaching-notes"), "");

    const download = page.waitForEvent("download");
    await page.locator("#employee-copy").getByRole("button", { name: "Download PDF" }).click();
    assert.equal((await download).suggestedFilename(), "HR-2027-0001-coaching.pdf");

    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#tab-coaching");
    await page.selectOption("#coaching-employee", "avery-quinn");
    assert.equal(await page.inputValue("#coaching-notes"), "Avery helped a colleague prepare for a presentation.");
    await page.selectOption("#coaching-followUp", "custom");
    await page.fill("#coaching-customDate", "2027-01-02");
    await page.click("#coaching-submit");
    assert.match(await page.locator("#coaching-form").innerText(), /follow-up date must be after/);
    await page.fill("#coaching-customDate", "2027-01-10");
    await page.click("#coaching-submit");
    assert.equal(await page.locator("#employee-copy").count(), 0);
    assert.match(await page.locator("#hr-inbox-summary").innerText(), /2/);

    await page.locator('[data-role-switch] [data-value="Employee"]').click();
    assert.equal(await page.locator("#coaching-form").count(), 0);
    assert.match(await page.locator("#records").innerText(), /HR-2027-0001/);
    assert.doesNotMatch(await page.locator("#records").innerText(), /HR-2027-0002/);

    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(await context.cookies(), []);
    assert.deepEqual(b.requests.filter((r) => !["GET", "HEAD"].includes(r.method)), []);
    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    await page.click("#tab-coaching");
    assert.equal(await page.inputValue("#coaching-notes"), "");
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});
