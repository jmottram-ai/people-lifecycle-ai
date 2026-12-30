import { test } from "node:test";
import assert from "node:assert/strict";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();
const role = (page, name) => page.locator('[data-role-switch] [data-value="' + name + '"]').click();

test("browser: HR edits templates and open reviews keep their version", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 390, height: 844 });
  try {
    const { page, context } = b;
    const p = page.locator("#tool-panel");
    for (const name of ["Employee", "Manager"]) {
      await role(page, name);
      assert.equal(await page.locator("#tab-templates").count(), 0);
    }
    await role(page, "Manager");
    await page.selectOption("#employee-select", "avery-quinn");
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    const originalQuestion = await page.locator("#screen-title").innerText();
    assert.match(await p.locator(".flow-top").innerText(), /Template v1/);

    await role(page, "HR");
    await page.click("#tab-templates");
    await page.selectOption("#template-section", "behavior");
    const items = () => page.locator(".template-item").evaluateAll((els) => els.map((e) => e.dataset.question));
    const initial = await items();

    await page.click("#template-retire-" + initial[0]);
    assert.deepEqual(await items(), initial.slice(1));
    const down = page.locator("#template-down-" + initial[1]);
    await down.focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await items(), [initial[2], initial[1], ...initial.slice(3)]);

    await page.click("#template-edit-" + initial[2]);
    await page.fill("#template-field-manager", "Shares priorities with colleagues.");
    await page.fill("#template-field-self", "I share priorities with colleagues.");
    await page.click("#template-save");
    assert.match(await page.locator(".template-list").innerText(), /Shares priorities with colleagues/);

    await page.click("#template-add");
    await page.fill("#template-field-manager", "Documented decisions clearly.");
    await page.fill("#template-field-self", "I document decisions clearly.");
    await page.click("#template-save");
    assert.equal((await items()).length, 5);

    for (const section of ["goals", "feedback"]) {
      await page.selectOption("#template-section", section);
      await page.click("#template-add");
      if (section === "goals") {
        await page.fill("#template-field-label", "Dependencies");
        await page.fill("#template-field-prompt", "What does this goal depend on?");
      } else {
        await page.fill("#template-field-manager", "Additional manager feedback");
        await page.fill("#template-field-self", "Additional employee feedback");
      }
      await page.click("#template-save");
    }
    await page.selectOption("#template-section", "core");
    while ((await items()).length > 1) await page.click("#template-retire-" + (await items())[0]);
    assert.equal(await page.locator('[id^="template-retire-"]').isDisabled(), true);
    const version = await page.locator("#template-version").innerText();

    await page.selectOption("#template-select", "survey");
    await page.click("#template-edit-survey-1");
    assert.equal(await page.locator('input[name="template-trend"][value="keep"]').isChecked(), true);
    await page.fill("#template-field-text", "I understand what my role requires.");
    await page.locator('input[name="template-trend"][value="new"]').check();
    await page.selectOption("#template-field-followUp", "check-ins");
    await page.click("#template-save");
    assert.match(await page.locator(".template-list").innerText(), /I understand what my role requires/);
    assert.match(await page.locator(".template-retired").textContent(), /New meaning/);

    await role(page, "Manager");
    assert.equal(await page.locator("#templates-panel").count(), 0);
    assert.equal(await page.locator("#screen-title").innerText(), originalQuestion);
    assert.match(await p.locator(".flow-top").innerText(), /Template v1/);
    await p.getByRole("button", { name: "Back to setup", exact: true }).click();
    await page.selectOption("#employee-select", "jordan-pike");
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    assert.match(await p.locator(".flow-top").innerText(), new RegExp(version));

    const seen = [];
    for (let i = 0; i < 11; i++) {
      seen.push(await page.locator("#screen-title").innerText());
      await p.getByRole("radio", { name: "4 · Often", exact: true }).check({ force: true });
      await page.click("#review-next");
    }
    assert.ok(seen.some((q) => /shares priorities with colleagues/i.test(q)));
    assert.equal(seen.length, 11);
    await page.click("#add-goal");
    assert.match(await p.innerText(), /Dependencies/);
    await p.getByRole("textbox", { name: "Dependencies", exact: true }).fill("Depends on the next team planning session.");
    await page.click("#review-next");
    assert.match(await p.innerText(), /Additional manager feedback/);
    await page.click("#review-next");
    assert.match(await p.innerText(), /Dependencies/);

    await role(page, "HR");
    await page.click("#tab-templates");
    await page.selectOption("#template-select", "annual");
    await page.click("#template-reset");
    await page.getByRole("button", { name: "Confirm reset", exact: true }).click();
    await page.selectOption("#template-section", "core");
    assert.equal((await items()).length, 3);

    await role(page, "Employee");
    await page.click("#tab-reviews");
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    await role(page, "HR");
    await page.click("#review-view-review");
    assert.equal(await page.locator("#tab-templates").count(), 1);

    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(await context.cookies(), []);
    assert.deepEqual(b.requests.filter((r) => !["GET", "HEAD"].includes(r.method)), []);
    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    await role(page, "HR");
    await page.click("#tab-templates");
    assert.equal(await page.locator("#template-version").innerText(), "Template v1");

    await page.goto(b.base + "/?tool=templates");
    await page.waitForSelector("#tool-panel > *");
    assert.equal(await page.locator("#templates-panel").count(), 0);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});

test("browser: long review templates show only a quiet estimate, with no warning or timer", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage();
  try {
    const { page, context } = b;
    const dialogs = [];
    page.on("dialog", async (d) => { dialogs.push(d.message()); await d.dismiss(); });
    await context.addInitScript(() => {
      window.__intervals = 0;
      window.__timeouts = 0;
      const interval = window.setInterval;
      const timeout = window.setTimeout;
      window.setInterval = function (...args) { window.__intervals++; return interval.apply(this, args); };
      window.setTimeout = function (...args) { window.__timeouts++; return timeout.apply(this, args); };
    });
    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    await role(page, "HR");
    await page.click("#tab-templates");
    await page.selectOption("#template-section", "behavior");
    await page.evaluate(async () => {
      const { templates } = await import("/templates.js");
      for (let i = 0; i < 12; i++) {
        templates.add("annual", "behavior", { self: "I share update " + (i + 1) + ".", manager: "Shares update " + (i + 1) + "." }, "HR");
      }
    });
    await page.selectOption("#template-section", "core");
    await page.selectOption("#template-section", "behavior");

    const check = async (selector) => {
      const label = page.locator(selector);
      assert.equal(await label.innerText(), "About 24 minutes");
      const state = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return {
          classes: el.className,
          alert: Boolean(el.closest('[role="alert"], [role="alertdialog"], [role="timer"], .warn, .warning, .error')),
          timers: document.querySelectorAll('[role="timer"], [class*="countdown"], [class*="timer"], [id*="countdown"], [id*="timer"]').length,
          text: document.body.innerText,
          intervals: window.__intervals,
          muted: (() => {
            const probe = document.createElement("span");
            probe.className = "muted";
            el.parentElement.append(probe);
            const same = getComputedStyle(probe).color === getComputedStyle(el).color;
            probe.remove();
            return same;
          })(),
        };
      }, selector);
      assert.equal(state.alert, false);
      assert.doesNotMatch(state.classes, /warn|error|danger|alert/);
      assert.equal(state.muted, true);
      assert.equal(state.timers, 0);
      assert.equal(state.intervals, 0);
      assert.doesNotMatch(state.text, /(?:over|more than|exceeds?)\s+20\s+minutes|too long|time (?:left|remaining)|countdown|\bmin(?:utes)? left\b|ready to finish/i);
      assert.equal(await page.locator('#tool-panel [role="alert"], #tool-panel [role="alertdialog"]').count(), 0);
    };

    assert.match(await page.locator("#template-estimate").innerText(), /About 24 minutes/);
    assert.equal(await page.locator("#template-estimate").getAttribute("class"), "muted");
    assert.equal(await page.locator('#templates-panel [role="alert"], #templates-panel .warn, #templates-panel .error').count(), 0);
    assert.doesNotMatch(await page.locator("#templates-panel").innerText(), /20 minutes|too long|warning/i);

    for (const name of ["Manager", "Employee"]) {
      await role(page, name);
      await page.click("#tab-reviews");
      if (name === "Manager") await page.selectOption("#employee-select", "avery-quinn");
      await page.getByRole("button", { name: "Start review", exact: true }).click();
      const before = await page.evaluate(() => window.__timeouts);
      await check("#progress-time");
      await page.getByRole("radio", { name: "4 · Often", exact: true }).check({ force: true });
      await check("#progress-time");
      await page.click("#review-next");
      await check("#progress-time");
      assert.equal(await page.evaluate(() => window.__timeouts), before);
    }
    assert.deepEqual(dialogs, []);
    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});
