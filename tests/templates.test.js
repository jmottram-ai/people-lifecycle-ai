import { test } from "node:test";
import assert from "node:assert/strict";
import { createTemplateStore, templates, defaultTemplate, TEMPLATE_LIMITS, estimatedSeconds, estimateLabel } from "../public/templates.js";
import { EMPLOYEES, DEPARTMENTS } from "../public/data.js";
import { applyTemplate, newReview, sampleReview, reviewQuestions, reviewGoalFields, reviewFeedback, finishStep } from "../public/review-model.js";
import { createScheduler, DAY } from "../public/schedule.js";
import { reviewDocument, reviewDetails } from "../public/review-document.js";
import { createSurveyStore, SURVEY_GROUPS, SURVEY_PRIVACY } from "../public/survey-model.js";

const wording = { self: "I share useful updates.", manager: "Shares useful updates." };

test("default templates keep 5 department, 5 behavior and 3 core value questions", () => {
  for (const id of ["intro", "quarterly", "semiannual", "annual"]) {
    const t = defaultTemplate(id);
    assert.equal(t.version, 1);
    assert.equal(t.id, id);
    for (const d of DEPARTMENTS) assert.equal(t.sections["department:" + d.id].length, 5);
    assert.equal(t.sections.behavior.length, 5);
    assert.equal(t.sections.core.length, 3);
    assert.equal(t.sections.feedback.length, 3);
  }
});

test("HR edits create immutable versions; reordering, retiring and resetting preserve old reviews", () => {
  templates.clearAll();
  try {
    const e = EMPLOYEES[0];
    for (const id of ["intro", "quarterly", "semiannual", "annual"]) {
      const original = templates.get(id);
      for (const section of Object.keys(original.sections)) {
        const store = createTemplateStore();
        const start = store.get(id);
        const input = section === "goals" ? { label: "Dependencies", prompt: "What other work does this depend on?" } : wording;
        let t = store.add(id, section, input, "HR");
        const added = t.sections[section].at(-1);
        assert.equal(t.version, 2);
        t = store.move(id, section, added.id, -1, "HR");
        assert.equal(t.sections[section].at(-2).id, added.id);
        const changed = section === "goals" ? { prompt: "What does this goal depend on?" } : { self: "I share clear updates." };
        t = store.reword(id, section, added.id, changed, "HR");
        assert.deepEqual({ ...t.sections[section].find((q) => q.id === added.id) }, { ...added, ...changed });
        t = store.retire(id, section, added.id, "HR");
        assert.equal(t.sections[section].some((q) => q.id === added.id), false);
        assert.equal(store.get(id, 2).sections[section].at(-1).id, added.id);
        assert.deepEqual(store.get(id, 1), start);
        t = store.reset(id, "HR");
        assert.deepEqual(t.sections, start.sections);
        assert.equal(t.version, 6);
        assert.equal(store.get(id, 5).sections[section].some((q) => q.id === added.id), false);
      }
    }

    const old = applyTemplate(newReview(), templates.get("annual"));
    const first = templates.get("annual").sections.behavior[0];
    templates.retire("annual", "behavior", first.id, "HR");
    let t = templates.add("annual", "goals", { label: "Dependencies", prompt: "What does this depend on?" }, "HR");
    templates.retire("annual", "feedback", "feedback-1", "HR");
    t = templates.get("annual");
    const current = applyTemplate(newReview(), t);
    assert.equal(reviewQuestions(old, e).length, 13);
    assert.equal(reviewQuestions(current, e).length, 12);
    assert.equal(reviewQuestions(current, e).some((q) => q.id === first.id), false);
    assert.equal(finishStep(current, e), 14);
    assert.equal(reviewGoalFields(current).at(-1).label, "Dependencies");
    assert.equal(reviewFeedback(current, "self").length, 2);
    assert.equal(templates.get("quarterly").version, 1);

    const self = sampleReview(e, "annual", "self", t);
    const manager = sampleReview(e, "annual", "manager", templates.get("annual", 1));
    const doc = reviewDocument(reviewDetails(e, "annual"), e, self, manager, "");
    assert.match(JSON.stringify(doc), /Template v4 \(self-review\) · Template v1 \(manager review\)/);
    assert.match(JSON.stringify(doc), /Dependencies/);
    const same = reviewDocument(reviewDetails(e, "annual"), e, self, sampleReview(e, "annual", "manager", t), "");
    assert.match(JSON.stringify(same), /"Template v4"/);
  } finally {
    templates.clearAll();
  }
});

test("templates reject non-HR edits, empty or long questions, and empty sections", () => {
  const s = createTemplateStore();
  const q = s.get("annual").sections.core[0];
  for (const role of ["Employee", "Manager"]) {
    assert.throws(() => s.add("annual", "behavior", wording, role), /Only HR/);
    assert.throws(() => s.reword("annual", "core", q.id, wording, role), /Only HR/);
    assert.throws(() => s.move("annual", "core", q.id, 1, role), /Only HR/);
    assert.throws(() => s.retire("annual", "core", q.id, role), /Only HR/);
    assert.throws(() => s.reset("annual", role), /Only HR/);
  }
  assert.throws(() => s.add("annual", "behavior", { self: " ", manager: "Hello" }, "HR"), /required/);
  assert.throws(() => s.add("annual", "behavior", { self: "x".repeat(TEMPLATE_LIMITS.text + 1), manager: "Hello" }, "HR"), /characters/);
  s.add("annual", "behavior", { self: "x".repeat(TEMPLATE_LIMITS.text), manager: "Hello" }, "HR");
  let list = s.get("annual").sections.core;
  while (list.length > 1) {
    s.retire("annual", "core", list[0].id, "HR");
    list = s.get("annual").sections.core;
  }
  const before = s.get("annual");
  assert.throws(() => s.retire("annual", "core", list[0].id, "HR"), /at least one/);
  assert.deepEqual(s.get("annual"), before);
  assert.deepEqual(s.move("annual", "core", list[0].id, 1, "HR"), before);
  const copy = s.get("annual");
  copy.sections.core[0].self = "Changed outside";
  assert.deepEqual(s.get("annual"), before);
  s.clearAll();
  assert.deepEqual(s.get("annual"), defaultTemplate("annual"));
});

test("scheduled reviews pin the template version when they open", () => {
  templates.clearAll();
  try {
    const s = createScheduler();
    const already = s.reviews().find((r) => r.opened);
    const jordanId = s.reviews("jordan-pike").find((r) => !r.opened).id;
    const jordan = () => s.get(jordanId);
    templates.add("annual", "behavior", wording, "HR");
    s.advanceTo(jordan().opensAt);
    assert.deepEqual(jordan().template, { id: "annual", version: 2 });
    templates.add("annual", "behavior", wording, "HR");
    templates.add("intro", "behavior", wording, "HR");
    const intro = s.reviews("samira-holt").find((r) => r.kind === "intro");
    s.advanceTo(intro.opensAt);
    assert.deepEqual(s.get(intro.id).template, { id: "intro", version: 2 });
    s.advanceTo(intro.opensAt + 20 * DAY);
    assert.deepEqual(jordan().template, { id: "annual", version: 2 });
    if (already) assert.deepEqual(s.get(already.id).template, already.template);
    assert.ok(s.reviews().filter((r) => !r.opened).every((r) => !r.template));
  } finally {
    templates.clearAll();
  }
});

test("estimated time is calculated from the template", () => {
  const s = createTemplateStore();
  assert.equal(estimateLabel(estimatedSeconds(s.get("annual"))), "About 15 minutes");
  for (let i = 0; i < 12; i++) s.add("annual", "behavior", wording, "HR");
  assert.equal(estimateLabel(estimatedSeconds(s.get("annual"))), "About 24 minutes");
  assert.equal(estimateLabel(estimatedSeconds(s.reset("annual", "HR"))), "About 15 minutes");
});

function assertProtected(report, min = SURVEY_PRIVACY.minimumResponses) {
  const visible = report.groups.filter((g) => !g.hidden);
  const hidden = report.groups.filter((g) => g.hidden);
  for (const g of hidden) {
    assert.equal(g.participation, null);
    assert.equal(g.overall, null);
    assert.equal(g.comments, null);
    for (const q of g.questions) assert.deepEqual(Object.keys(q).sort(), ["hidden", "id", "text", "trendId"]);
  }
  const c = report.company;
  const sum = (values) => values.reduce((a, b) => a + (b || 0), 0);
  if (c.overall) {
    assert.equal(c.overall.count - sum(visible.map((g) => g.overall?.count)), 0);
    assert.equal(c.overall.sum - sum(visible.map((g) => g.overall?.sum)), 0);
  }
  c.questions.forEach((q, i) => {
    if (q.hidden) {
      assert.equal("count" in q || "sum" in q || "average" in q, false);
      return;
    }
    assert.equal(q.count - sum(visible.map((g) => g.questions[i].count)), 0);
    assert.equal(q.sum - sum(visible.map((g) => g.questions[i].sum)), 0);
    assert.ok(q.count >= min);
  });
  if (c.comments !== null) assert.equal(c.comments - sum(visible.map((g) => g.comments)), 0);
  assert.equal(c.participationGroups - sum(visible.map((g) => g.participation.responded)), 0);
  if (c.participation) {
    const difference = c.participation.responded - sum(visible.map((g) => g.participation.responded));
    if (hidden.length) {
      assert.ok(hidden.length >= 2, "the remaining participation belongs to several hidden groups");
      assert.ok(difference >= min);
    } else assert.equal(difference, 0);
  }
}

test("survey rounds keep their version and survey trends follow wording, new and retired questions", () => {
  const s = createTemplateStore();
  const survey = createSurveyStore(s);
  const first = survey.open();
  const second = survey.open();
  for (let i = 0; i < 5; i++) survey.submit(first.id, "operations", { "survey-1": 4, "survey-2": 3 }, true);
  for (let i = 0; i < 3; i++) survey.submit(first.id, "finance", { "survey-1": 4 });
  for (let i = 0; i < 2; i++) survey.submit(first.id, "", { "survey-1": 4 });

  let t = s.reword("survey", "survey", "survey-1", { text: "I clearly know what is expected of me." }, "HR");
  assert.equal(t.sections.survey[0].trendId, "survey-1");
  t = s.reword("survey", "survey", "survey-2", { text: "My team has enough training." }, "HR", "new");
  const newTrend = t.sections.survey[1].trendId;
  assert.notEqual(newTrend, "survey-2");
  t = s.retire("survey", "survey", "survey-3", "HR");
  t = s.add("survey", "survey", { text: "The new request process works for me.", followUp: "request-board" }, "HR");
  const added = t.sections.survey.at(-1);
  assert.equal(added.trendId, added.id);

  assert.deepEqual(survey.form(first.id).template, first.template);
  assert.deepEqual(survey.form(second.id).template, first.template);
  const next = survey.open();
  assert.equal(next.template.version, 5);
  assert.throws(() => survey.submit(next.id, "operations", { "survey-3": 5 }), /not part/);
  assert.throws(() => survey.submit(first.id, "operations", { [added.id]: 5 }), /not part/);

  for (let i = 0; i < 4; i++) {
    survey.submit(next.id, "operations", { "survey-1": 5, "survey-2": 2, [added.id]: 1 });
  }
  assert.equal(survey.report(next.id).company.overall, null);
  for (let i = 0; i < 5; i++) survey.submit(next.id, "finance", { [added.id]: 3 });

  const partial = survey.report(next.id);
  assertProtected(partial);
  assert.equal(partial.groups.find((g) => g.name === "Operations").hidden, true);

  survey.submit(next.id, "operations", { "survey-1": 5 });
  assertProtected(survey.report(next.id));

  const trends = survey.trends();
  const get = (id) => trends.find((x) => x.trendId === id);
  assert.equal(get("survey-1").ended, null);
  assert.ok(get("survey-1").markers.some((m) => m.version === 2 && /wording updated/.test(m.label)));
  assert.equal(get("survey-2").ended, 3);
  assert.equal(get("survey-2").points[0].average, 3);
  assert.equal(get(newTrend).started, 3);
  assert.equal(get("survey-3").ended, 4);
  assert.equal(get(added.id).started, 5);

  const reset = s.reset("survey", "HR");
  assert.deepEqual(reset.sections, defaultTemplate("survey").sections);
  assert.equal(survey.open().template.version, 6);
  assert.equal(survey.form(next.id).template.version, 5);
  assertProtected(survey.report(first.id));
  assert.equal(survey.trends().find((x) => x.trendId === added.id).ended, 6);
  survey.clearAll();
  assert.deepEqual(survey.reports(), []);
});

test("survey company numbers never reveal a hidden group by subtraction", () => {
  const cases = [
    [15, 11, 7, 6, 4, 1],
    [15, 11, 7, 6, 5, 1],
    [15, 11, 7, 6, 0, 0],
    [0, 0, 0, 0, 0, 3],
    [5, 0, 0, 0, 0, 0],
    [1, 1, 1, 1, 1, 1],
    [0, 0, 0, 0, 0, 0],
  ];
  for (let n = 0; n < 6; n++) {
    for (let v = 0; v <= 6; v++) {
      const counts = [8, 7, 6, 5, 5, 5];
      counts[n] = v;
      cases.push(counts);
    }
  }
  for (const counts of cases) {
    const store = createTemplateStore();
    const survey = createSurveyStore(store);
    const old = survey.open();
    const fill = (form) => {
      const q = form.template.sections.survey;
      SURVEY_GROUPS.forEach((g, i) => {
        const count = counts[i];
        if (!count) return;
        const answers = {};
        const answerCount = i === 0 ? 4 : count;
        answers[q[0].id] = { count: Math.min(count, answerCount), sum: Math.min(count, answerCount) * 4 };
        answers[q[1].id] = { count, sum: count * 3 };
        survey.seed(form.id, g === "Prefer not to say" ? "" : g, count, answers, i === 1 ? count : 0);
      });
    };
    fill(old);
    assertProtected(survey.report(old.id));
    store.retire("survey", "survey", "survey-3", "HR");
    store.reword("survey", "survey", "survey-2", { text: "A different survey meaning." }, "HR", "new");
    const next = survey.open();
    fill(next);
    assertProtected(survey.report(next.id));
    assertProtected(survey.report(old.id));
  }

  const survey = createSurveyStore(createTemplateStore());
  const form = survey.open();
  [15, 11, 7, 6, 4, 1].forEach((n, i) => {
    if (n) survey.seed(form.id, i === 5 ? "" : SURVEY_GROUPS[i], n, { "survey-1": { count: n, sum: n * 4 } });
  });
  const r = survey.report(form.id);
  assert.deepEqual(r.company.participation, { responded: 44, invited: 56, rate: 79 });
  assert.equal(r.company.questions[0].count, 39);
  assert.match(r.company.scoreLabel, /5 or more/);
  assert.equal(r.groups.find((g) => g.name === "Prefer not to say").hidden, true);

  const stricter = createSurveyStore(createTemplateStore(), { minimumResponses: 8 });
  const f = stricter.open();
  stricter.seed(f.id, "marketing", 7, { "survey-1": { count: 7, sum: 21 } });
  assert.equal(stricter.report(f.id).groups.find((g) => g.name === "Marketing & Administration").hidden, true);
});
