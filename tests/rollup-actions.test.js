import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createScheduler } from "../public/schedule.js";
import { createSurveyStore } from "../public/survey-model.js";
import { seedSurvey } from "../public/survey-seed.js";
import { createTemplateStore } from "../public/templates.js";
import { createMemorySession } from "../public/memory.js";
import { buildRollup, summarizeReviewMetrics } from "../public/rollup-model.js";
import { createActionPlanStore, suggestActionPlan, ACTION_STATUSES } from "../public/action-plans-model.js";
import { handleAssist } from "../src/assist.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

test("Branch & Department Rollup enforces <5 survey anonymity threshold and shows visible branches", () => {
  const templates = createTemplateStore();
  const surveyStore = createSurveyStore(templates);
  const form = surveyStore.open();
  seedSurvey(surveyStore, form);
  const report = surveyStore.report(form.id);
  const sched = createScheduler({ today: "2027-01-03" });

  const branchRollup = buildRollup({ scheduler: sched, surveyReport: report, mode: "branch" });
  assert.equal(branchRollup.rows.length, 4);
  assert.equal(branchRollup.hasHiddenGroups, true);
  assert.equal(branchRollup.privacyNote, "Some results are hidden to protect small groups.");

  const oakridge = branchRollup.rows.find((r) => r.id === "oakridge-depot");
  assert.ok(oakridge);
  assert.equal(oakridge.survey.hidden, true);
  assert.equal(oakridge.survey.responded, null);
  assert.deepEqual(oakridge.survey.topThemes, []);

  const central = branchRollup.rows.find((r) => r.id === "northvale-central");
  assert.ok(central);
  assert.equal(central.survey.hidden, false);
  assert.equal(central.survey.responded, 26);
  assert.equal(central.survey.invited, 32);
  assert.ok(central.survey.focusTheme && central.survey.strengthTheme);
  assert.ok(central.coaching.perMonth > 0);

  const deptRollup = buildRollup({ scheduler: sched, surveyReport: report, mode: "department" });
  const hiddenDept = deptRollup.rows.find((r) => r.name === "Marketing & Administration");
  assert.ok(hiddenDept);
  assert.equal(hiddenDept.survey.hidden, true);
  const visibleDepts = deptRollup.rows.filter((r) => !r.survey.hidden);
  assert.equal(visibleDepts.length, 4);
});

test("Rollup review metrics exclude unlinked manual reviews from on-time rate", () => {
  const team = Array.from({ length: 5 }, (_, i) => ({
    id: "person-" + i,
    name: "Synthetic Person " + i,
    firstName: "Person",
    department: "operations",
    startDate: i === 0 ? "2026-10-01" : "",
    cadence: "semiannual",
  }));
  const s = createScheduler({ today: "2027-01-03", custom: true, people: team });
  s.recordManual("person-1", "annual");
  const metrics = summarizeReviewMetrics(s, ["operations"]);
  assert.equal(metrics.completedEmployees, 1);
  assert.equal(metrics.onTimeRate, null);
});

test("Manager Action Plans: deterministic suggestions, creation, status transitions, and zero side effects on reviews/coaching/surveys", () => {
  const a1 = suggestActionPlan({ sourceKind: "Survey theme", sourceLabel: "Cross-team response speed" });
  const a2 = suggestActionPlan({ sourceKind: "Survey theme", sourceLabel: "Cross-team response speed" });
  assert.deepEqual(a1, a2);

  const custom1 = suggestActionPlan({ sourceKind: "Coaching trend", sourceLabel: "Parts counter handoff rhythm" });
  const custom2 = suggestActionPlan({ sourceKind: "Coaching trend", sourceLabel: "Parts counter handoff rhythm" });
  assert.deepEqual(custom1, custom2);
  assert.ok(custom1.title.includes("Parts counter handoff rhythm"));

  // Confirm no Math.random is used in action-plans-model.js or rollup-model.js
  const actionSrc = readFileSync(new URL("../public/action-plans-model.js", import.meta.url), "utf8");
  const rollupSrc = readFileSync(new URL("../public/rollup-model.js", import.meta.url), "utf8");
  assert.equal(actionSrc.includes("Math.random"), false);
  assert.equal(rollupSrc.includes("Math.random"), false);

  const mem = createMemorySession();
  mem.saveReview("jordan-pike", "annual", "self", { complete: false, notes: "Keep intact" });
  mem.saveCoaching("jordan-pike", { type: "Compliment", notes: "Great help", heldBy: "Dana", date: "2027-01-02" });

  const store = createActionPlanStore();
  const initialCount = store.list().length;
  const created = store.add({
    title: a1.title,
    sourceKind: "Survey theme",
    sourceLabel: "Cross-team response speed",
    ownerRole: "Operations Manager",
    targetDate: "2027-02-05",
    status: "Open",
  });
  assert.equal(store.list().length, initialCount + 1);
  assert.equal(created.status, "Open");

  store.setStatus(created.id, "In Progress");
  assert.equal(store.list("In Progress").some((x) => x.id === created.id), true);

  store.setStatus(created.id, "Done");
  assert.equal(store.list("Done").some((x) => x.id === created.id), true);

  const cycled = store.cycleStatus(created.id);
  assert.equal(cycled.status, ACTION_STATUSES[0]);

  // Existing session review and coaching drafts are completely unaffected
  assert.equal(mem.readReview("jordan-pike", "annual", "self").notes, "Keep intact");
  assert.equal(mem.readCoaching("jordan-pike").notes, "Great help");
  assert.equal(mem.readInbox().length, 0);
});

test("Worker /api/assist supports actionPlan task and scrubs employee names", async () => {
  let sentBody = null;
  const mockFetch = async (_url, opts) => {
    sentBody = JSON.parse(opts.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: "Run a 15-minute Tuesday handoff review and check SLA compliance in 30 days." } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const req = new Request("https://people.jmottram-ai.com/api/assist", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://people.jmottram-ai.com" },
    body: JSON.stringify({
      provider: "openai",
      apiKey: "sk-test-synthetic-1234567890",
      task: "actionPlan",
      text: "Survey theme: Cross-team response speed. Discussed with Jordan Pike.",
    }),
  });
  const res = await handleAssist(req, mockFetch);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.text.includes("Tuesday handoff review"));
  const userMsg = sentBody.messages.find((m) => m.role === "user").content;
  assert.equal(userMsg.includes("Jordan Pike"), false);
  assert.ok(userMsg.includes("[employee]"));
});

useBrowser();
test("browser: Branch Rollup & Manager Action Plans render cleanly at 320, 390, and 1440px without sideways scroll", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  for (const width of [320, 390, 1440]) {
    const b = await openPage({ width, height: width < 700 ? 844 : 1000 });
    try {
      const { page } = b;
      await page.click("#tab-rollup");
      await page.waitForSelector("#branch-rollup-card");

      const privacy = await page.locator("#rollup-privacy-note").innerText();
      assert.equal(privacy.trim(), "Some results are hidden to protect small groups.");

      if (width <= 640) {
        assert.equal(await page.locator("#rollup-cards").isVisible(), true);
        assert.equal(await page.locator(".rollup-table-wrap").isVisible(), false);
      } else {
        assert.equal(await page.locator(".rollup-table-wrap").isVisible(), true);
        assert.equal(await page.locator("#rollup-cards").isVisible(), false);
      }

      // Suggest an action plan in Demo Mode and add it
      await page.click("#action-suggest-btn");
      const suggested = await page.locator("#action-title").inputValue();
      assert.ok(suggested.length > 15);
      await page.click("#action-add-btn");
      assert.equal(await page.locator(".action-item").count(), 3);

      // Update status of first action item to Done
      const firstSelect = page.locator(".action-item select").first();
      await firstSelect.selectOption("Done");
      assert.equal(await page.locator('.action-item[data-action-status="Done"]').count(), 1);

      // Verify no sideways scroll and >= 44px controls on phone widths
      const check = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
        const small = [...document.querySelectorAll("#rollup-screen button, #rollup-screen select, #rollup-screen input")]
          .filter((el) => el.getClientRects().length)
          .map((el) => ({ id: el.id || el.textContent.trim().slice(0, 20), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
          .filter((x) => x.h < 44 || x.w < 44);
        return { overflow, small };
      });
      assert.equal(check.overflow, false, "overflow at " + width);
      if (width <= 640) assert.deepEqual(check.small, [], "small controls at " + width);
      assert.deepEqual(relevantErrors(b.errors), []);
    } finally {
      await b.close();
    }
  }
});
