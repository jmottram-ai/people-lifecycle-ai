import { session, screens, render } from "./app.js";
import { h, area } from "./dom.js";
import { DEPARTMENTS } from "./data.js";
import { btn } from "./reviews.js";
import { surveys, SURVEY_GROUPS, SURVEY_PRIVACY, NO_DEPARTMENT } from "./survey-model.js";
import { seedSurvey, JUNE_SCORES } from "./survey-seed.js";
import { PREVIOUS_SURVEY_ACTIONS } from "./survey-defaults.js";
import { templates, estimateLabel, estimatedSeconds } from "./templates.js";

export const SURVEY_CONFIG = { responseTarget: 80, engagementTarget: 3.6 };
export const surveyExtensions = { hrParticipation: null };

let rounds = [];
let view = "take";
let selectedRound = null;
let group = null;
let trendId = null;
let drafts = new Map();
let submitted = new Set();
let comment = "";
let error = "";
let actions = defaultActions();
let seeded = new Set();

function defaultActions() {
  return [
    "Share team results in the next team meeting and agree one action together.",
    "Ask teams which request types still take too long to answer.",
  ];
}

export function ensureSurvey() {
  if (!rounds.length) {
    const form = surveys.open();
    seedSurvey(surveys, form);
    rounds.push(form.id);
    seeded.add(form.id);
    selectedRound = form.id;
  }
}

const currentRound = () => rounds[rounds.length - 1];
const fmt = (n) => n === null || n === undefined ? "–" : n.toFixed(1);
function signed(n) {
  const v = Math.round(n * 10) / 10;
  if (v === 0) return "No change";
  return (v > 0 ? "+" : "") + v.toFixed(1);
}

function redraw(focus) {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

function draftFor(id) {
  if (!drafts.has(id)) drafts.set(id, { department: "", answers: {} });
  return drafts.get(id);
}

const SCALE = [[1, "Strongly disagree"], [2, "Disagree"], [3, "Neither"], [4, "Agree"], [5, "Strongly agree"]];

function takeSurvey() {
  const id = currentRound();
  const { template } = surveys.form(id);
  const d = draftFor(id);
  if (submitted.has(id)) {
    return h("section", { class: "card stack review-screen", id: "survey-thanks" },
      h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Thank you"),
      h("p", { class: "callout success", role: "status" }, "Thank you. Your answers were added to the anonymous totals."),
      h("p", { class: "muted" }, "Template v" + template.version + " · You can submit this survey once during this visit."));
  }

  const department = h("select", {
    id: "survey-department", "aria-describedby": "survey-department-help",
    onchange: (e) => { d.department = e.target.value; },
  },
    h("option", { value: "", selected: !d.department }, "Prefer not to say"),
    SURVEY_GROUPS.filter((g) => g !== NO_DEPARTMENT).map((g) => h("option", { value: g, selected: d.department === g }, g)));

  const progress = h("p", { class: "hint", id: "survey-progress" });
  const update = () => {
    progress.textContent = Object.keys(d.answers).length + " of " + template.sections.survey.length + " questions answered";
  };
  update();

  const questions = template.sections.survey.map((q, i) => {
    const action = q.followUp ? PREVIOUS_SURVEY_ACTIONS.find((a) => a.id === q.followUp) : null;
    return h("fieldset", { class: "survey-question", id: "survey-q-" + q.id },
      h("legend", { class: "wrap-text" }, (i + 1) + ". " + q.text),
      action ? h("p", { class: "hint wrap-text" }, "Since the June 2026 survey: " + action.action + " June result: " + fmt(action.june) + ".") : null,
      h("div", { class: "survey-scale" }, SCALE.map(([value, label]) =>
        h("label", { class: "survey-option" },
          h("input", {
            type: "radio", name: "survey-" + q.id, value: String(value),
            checked: d.answers[q.id] === value,
            "aria-label": value + " · " + label,
            onchange: () => { d.answers[q.id] = value; update(); },
          }),
          h("span", { "aria-hidden": "true", class: "survey-number" }, String(value)),
          h("span", {}, label)))));
  });

  return h("section", { class: "card stack review-screen", id: "survey-form" },
    h("div", { class: "actions" },
      h("div", {},
        h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Engagement survey"),
        h("p", { class: "muted lead" }, "Engagement survey · open until Jan 8, 2027 · 5 days left")),
      h("span", { class: "tag-info" }, "Template v" + template.version)),
    h("p", {}, "Your answers are anonymous. Results are only shown for groups with at least " + SURVEY_PRIVACY.minimumResponses + " responses, and answers are never linked to you."),
    h("p", { class: "muted", id: "survey-estimate" }, estimateLabel(estimatedSeconds(template))),
    h("div", { class: "field" },
      h("label", { for: "survey-department", class: "field-label" }, "Department (optional)"),
      department,
      h("span", { class: "hint", id: "survey-department-help" }, "Used only to group results. Marketing and Administration are reported together.")),
    questions,
    h("div", { class: "field" },
      h("label", { for: "survey-comment", class: "field-label" }, "Anything else you'd like to share? (optional)"),
      area("survey-comment", comment, (v) => { comment = v; }, { rows: 3, maxlength: 1000 }),
      h("span", { class: "hint" }, "Comments are only counted. The text is discarded when you submit.")),
    progress,
    error ? h("p", { class: "callout error", role: "alert", id: "survey-error", tabindex: "-1" }, error) : null,
    h("div", { class: "button-row submit-actions" },
      btn("Submit survey", () => {
        const missing = template.sections.survey.find((q) => !d.answers[q.id]);
        if (missing) {
          error = "Answer every rating question before submitting. Only the department and comment are optional.";
          redraw(null);
          document.querySelector("#survey-q-" + missing.id + " input")?.focus();
          return;
        }
        if (submitted.has(id)) return;
        try {
          surveys.submit(id, d.department, d.answers, Boolean(comment.trim()));
          submitted.add(id);
          drafts.delete(id);
          comment = "";
          error = "";
          selectedRound = id;
          render();
          document.getElementById("screen-title")?.focus();
        } catch (e) {
          error = e.message;
          redraw("survey-error");
        }
      }, "primary", { id: "survey-submit" }),
      btn("Fill in sample answers", () => {
        template.sections.survey.forEach((q, i) => { d.answers[q.id] = i % 3 === 0 ? 5 : 4; });
        error = "";
        redraw("survey-submit");
      }, "ghost", { id: "survey-sample" })));
}

function stat(label, value, note) {
  return h("div", { class: "survey-stat" },
    h("div", { class: "hint" }, label),
    h("strong", {}, value),
    note ? h("div", { class: "hint" }, note) : null);
}

function questionResults(questions) {
  return h("div", { class: "survey-results" }, questions.map((q) => {
    if (q.hidden) return h("div", { class: "survey-result", "data-trend": q.trendId },
      h("p", { class: "wrap-text" }, q.text),
      h("span", { class: "muted" }, "Hidden to protect anonymity"));
    const june = JUNE_SCORES[q.trendId];
    const fill = h("div", { class: "survey-bar-fill" });
    fill.style.width = (q.average / 5 * 100) + "%";
    return h("div", { class: "survey-result", "data-trend": q.trendId },
      h("p", { class: "wrap-text" }, q.text),
      h("div", { class: "survey-result-values" },
        h("strong", {}, fmt(q.average) + " / 5"),
        h("span", { class: "hint" }, q.count + " answers"),
        h("span", { class: "hint" }, june === undefined ? "New trend" : "June " + fmt(june) + " · " + signed(q.average - june))),
      h("div", { class: "survey-bar", "aria-hidden": "true" }, fill));
  }));
}

function followUps(questions) {
  const form = surveys.form(selectedRound).template;
  const rows = PREVIOUS_SURVEY_ACTIONS.flatMap((action) =>
    form.sections.survey.filter((q) => q.followUp === action.id).map((q) => {
      const result = questions.find((r) => r.id === q.id);
      let status = "Hidden to protect anonymity";
      if (result && !result.hidden) {
        const diff = Math.round((result.average - action.june) * 10) / 10;
        status = (diff > 0 ? "Improved" : diff < 0 ? "Declined" : "No change") + " · June " + fmt(action.june) + " → " + fmt(result.average);
      }
      return h("li", {},
        h("p", { class: "wrap-text" }, h("strong", {}, action.action)),
        h("p", { class: "muted wrap-text" }, q.text),
        h("p", {}, status));
    }));
  return h("section", { class: "card stack" },
    h("h3", { class: "panel-title" }, "Follow-up on the June survey"),
    rows.length ? h("ul", { class: "survey-followups" }, rows) : h("p", { class: "muted" }, "This survey has no follow-up questions."),
    h("h3", { class: "panel-title" }, "Suggested next actions"),
    actions.map((text, i) => h("div", { class: "field" },
      h("label", { for: "survey-action-" + i, class: "field-label" }, "Next action " + (i + 1)),
      area("survey-action-" + i, text, (v) => { actions[i] = v; }, { rows: 2, maxlength: 300 }))));
}

function roundPicker(report) {
  return h("div", { class: "actions" },
    h("div", { class: "field survey-picker" },
      h("label", { for: "survey-round", class: "field-label" }, "Survey round"),
      h("select", {
        id: "survey-round",
        onchange: (e) => { selectedRound = e.target.value; redraw("survey-round"); },
      }, rounds.map((id, i) => h("option", { value: id, selected: id === selectedRound },
        "Survey " + (i + 1) + " · Template v" + surveys.form(id).template.version)))),
    session.getRole() === "HR"
      ? h("div", { class: "button-row" },
          btn("Open new survey with current template", () => {
            const form = surveys.open();
            rounds.push(form.id);
            selectedRound = form.id;
            comment = "";
            error = "";
            redraw("survey-round");
          }, "ghost", { id: "survey-new-round", disabled: surveys.form(currentRound()).template.version === templates.get("survey").version }),
          !seeded.has(report.id) ? btn("Add synthetic sample responses", () => {
            seedSurvey(surveys, surveys.form(report.id), { newRound: true });
            seeded.add(report.id);
            redraw("survey-round");
          }, "ghost", { id: "survey-seed-round" }) : null)
      : null);
}

function privacyNote() {
  return h("p", { class: "hint survey-privacy-note" },
    "Some results are hidden to protect a small “Prefer not to say” group.");
}

function departmentScorecard(role) {
  const report = surveys.report(selectedRound);
  if (!group) group = DEPARTMENTS[0].surveyGroup;
  const g = report.groups.find((x) => x.name === group);
  const picker = h("div", { class: "field survey-picker" },
    h("label", { for: "survey-group", class: "field-label" }, "Department"),
    h("select", {
      id: "survey-group",
      onchange: (e) => { group = e.target.value; redraw("survey-group"); },
    }, SURVEY_GROUPS.map((name) => h("option", { value: name, selected: name === group }, name))));

  const comparable = g.questions.filter((q) => !q.hidden && JUNE_SCORES[q.trendId] !== undefined);
  const change = comparable.length
    ? comparable.reduce((n, q) => n + (q.average - JUNE_SCORES[q.trendId]), 0) / comparable.length
    : null;

  return h("div", { class: "stack review-screen" },
    h("section", { class: "card stack", id: "survey-department-card" },
      h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, role === "HR" ? "Department scorecard" : "Manager scorecard"),
      roundPicker(report),
      picker,
      g.hidden && g.protectedByNoDepartment ? privacyNote() : null,
      g.hidden
        ? h("p", { class: "callout", id: "survey-hidden" }, "Results are hidden to keep answers anonymous. Results are shown only for groups with at least " +
            SURVEY_PRIVACY.minimumResponses + " responses; another group may also be hidden to prevent identifying a smaller group.")
        : [
            h("div", { class: "survey-stats" },
              stat("Responses", String(g.participation.responded), g.participation.invited ? "of " + g.participation.invited + " people" : null),
              stat("Response rate", g.participation.rate === null ? "–" : g.participation.rate + "%"),
              stat("Engagement average", g.overall ? fmt(g.overall.average) : "–"),
              stat("Change vs June 2026", change === null ? "–" : signed(change))),
            h("h3", { class: "panel-title" }, "Question results · Template v" + report.version),
            questionResults(g.questions),
            h("p", { class: "hint" }, commentText(g.comments)),
          ]),
    g.hidden ? null : followUps(g.questions));
}

function commentText(count) {
  return count === null ? "Comment count not shown, to protect anonymity." : "Comments received: " + count;
}

const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, content) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (content !== undefined) el.textContent = String(content);
  return el;
}

function trendChart(series) {
  const ticks = [];
  if (JUNE_SCORES[series.trendId] !== undefined) ticks.push({ label: "June 2026", value: JUNE_SCORES[series.trendId] });
  const versions = new Set([
    ...series.points.map((p) => p.version),
    ...series.markers.map((m) => m.version),
  ]);
  for (const version of [...versions].sort((a, b) => a - b)) {
    const points = series.points.filter((p) => p.version === version);
    const marker = series.markers.find((m) => m.version === version);
    if (!points.length) ticks.push({ label: "v" + version, value: undefined, marker });
    points.forEach((p, i) => ticks.push({
      label: "S" + (rounds.indexOf(p.round) + 1) + " · v" + version,
      value: p.average,
      marker: i === 0 ? marker : null,
      ended: false,
    }));
  }
  const width = 640, height = 250, left = 42, right = 30, top = 30, bottom = 44;
  const x = (i) => ticks.length <= 1 ? (left + width - right) / 2 : left + i * (width - left - right) / (ticks.length - 1);
  const y = (v) => top + (5 - v) / 4 * (height - top - bottom);
  const chart = svg("svg", {
    viewBox: "0 0 " + width + " " + height, class: "survey-chart", role: "img",
    "aria-label": "Trend: " + series.text + ". " + ticks.map((t) =>
      t.label + ": " + (typeof t.value === "number" ? fmt(t.value) : t.value === null ? "hidden" : "template change")).join("; "),
  });
  for (let v = 1; v <= 5; v++) {
    chart.append(svg("line", { x1: left, x2: width - right, y1: y(v), y2: y(v), class: "chart-grid" }));
    chart.append(svg("text", { x: left - 10, y: y(v) + 4, "text-anchor": "end", class: "chart-label" }, v));
  }
  let path = "";
  let previous = false;
  ticks.forEach((t, i) => {
    if (t.marker) {
      chart.append(svg("line", { x1: x(i), x2: x(i), y1: top - 8, y2: height - bottom, class: "chart-marker", "data-version": t.marker.version }));
      chart.append(svg("text", { x: x(i), y: top - 13, "text-anchor": "middle", class: "chart-label" }, "v" + t.marker.version));
    }
    if (typeof t.value === "number") {
      path += (previous ? " L " : " M ") + x(i) + " " + y(t.value);
      previous = true;
    } else if (t.value === null) previous = false;
  });
  chart.append(svg("path", { d: path, class: "chart-line", fill: "none" }));
  ticks.forEach((t, i) => {
    if (typeof t.value === "number") chart.append(svg("circle", { cx: x(i), cy: y(t.value), r: 5, class: "chart-point" }));
    if (ticks.length <= 8 || i === 0 || i === ticks.length - 1 || i % Math.ceil(ticks.length / 6) === 0) {
      const alignment = ticks.length > 1 && i === 0 ? " chart-label-first"
        : ticks.length > 1 && i === ticks.length - 1 ? " chart-label-last" : "";
      chart.append(svg("text", { x: x(i), y: height - bottom + 23, "text-anchor": "middle", class: "chart-label chart-x-label" + alignment }, t.label));
    }
  });
  return h("div", { class: "survey-chart-wrap", tabindex: "0", role: "region", "aria-label": "Survey trend chart" }, chart);
}

function trendsCard() {
  const all = surveys.trends();
  if (!all.some((s) => s.trendId === trendId)) trendId = all[0]?.trendId;
  const selected = all.find((s) => s.trendId === trendId);
  if (!selected) return null;
  return h("section", { class: "card stack", id: "survey-trends" },
    h("h3", { class: "panel-title" }, "Company question trends"),
    h("div", { class: "field" },
      h("label", { for: "survey-trend", class: "field-label" }, "Question"),
      h("select", {
        id: "survey-trend",
        onchange: (e) => { trendId = e.target.value; redraw("survey-trend"); },
      }, all.map((s) => h("option", { value: s.trendId, selected: s.trendId === trendId },
        s.text + (s.ended !== null ? " (ended in Template v" + s.ended + ")" : ""))))),
    selected.ended !== null
      ? h("p", { class: "muted" }, "This trend ended in Template v" + selected.ended + ". Earlier results are kept below.")
      : null,
    trendChart(selected),
    h("p", { class: "hint" }, "Dashed lines mark template changes. Scores range from 1 to 5."),
    selected.markers.length
      ? h("ul", { class: "survey-markers" }, selected.markers.map((m) => h("li", {}, m.label)))
      : h("p", { class: "hint" }, "No template changes for this question."),
    h("ul", { class: "survey-markers", "aria-label": "Trend values" },
      JUNE_SCORES[selected.trendId] !== undefined ? h("li", {}, "June 2026: " + fmt(JUNE_SCORES[selected.trendId])) : null,
      selected.points.map((p) => h("li", {}, "Survey " + (rounds.indexOf(p.round) + 1) + " · Template v" + p.version + ": " +
        (p.average === null ? "Hidden to protect anonymity" : fmt(p.average))))));
}

function executiveScorecard() {
  const report = surveys.report(selectedRound);
  const c = report.company;
  const below = report.groups.filter((g) => !g.hidden && g.overall && g.overall.average < SURVEY_CONFIG.engagementTarget);
  const visibleQuestions = c.questions.filter((q) => !q.hidden);
  const sorted = [...visibleQuestions].sort((a, b) => b.average - a.average);
  return h("div", { class: "stack review-screen" },
    h("section", { class: "card stack", id: "survey-executive" },
      h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Executive scorecard"),
      roundPicker(report),
      h("div", { class: "survey-stats" },
        stat("Participation", c.participation ? c.participation.responded + " of " + c.participation.invited : "Hidden",
          c.participation ? c.participation.rate + "% of employees · all groups" : null),
        stat("Engagement average", c.overall ? fmt(c.overall.average) : "–"),
        stat("Reporting groups below " + SURVEY_CONFIG.engagementTarget.toFixed(1), String(below.length)),
        stat("Comments received", c.comments === null ? "Hidden" : String(c.comments))),
      h("p", { class: "muted", id: "survey-score-label" }, c.scoreLabel),
      report.groups.some((g) => g.protectedByNoDepartment) ? privacyNote() : null,
      h("table", { class: "people-table", role: "table" },
        h("thead", { role: "rowgroup" }, h("tr", { role: "row" },
          ["Reporting group", "Responses", "Response rate", "Engagement average"].map((name) => h("th", { scope: "col", role: "columnheader" }, name)))),
        h("tbody", { role: "rowgroup" }, report.groups.map((g) =>
          h("tr", { role: "row", "data-survey-group": g.name },
            h("td", { role: "cell", "data-label": "Reporting group" }, h("strong", {}, g.name)),
            g.hidden
              ? h("td", { role: "cell", "data-label": "Results", colspan: "3" }, "Hidden to protect anonymity")
              : [
                  h("td", { role: "cell", "data-label": "Responses" },
                    g.participation.invited === null ? String(g.participation.responded) : g.participation.responded + " of " + g.participation.invited),
                  h("td", { role: "cell", "data-label": "Response rate" }, g.participation.rate === null ? "–" : g.participation.rate + "%"),
                  h("td", { role: "cell", "data-label": "Engagement average" }, g.overall ? fmt(g.overall.average) : "Hidden"),
                ])))),
      sorted.length ? h("div", { class: "callout" },
        h("strong", {}, "Executive summary"),
        h("p", {}, "Highest: " + sorted[0].text + " (" + fmt(sorted[0].average) + "). Lowest: " +
          sorted[sorted.length - 1].text + " (" + fmt(sorted[sorted.length - 1].average) + ").")) : null),
    h("section", { class: "card stack" },
      h("h3", { class: "panel-title" }, "Company question results · Template v" + report.version),
      h("p", { class: "hint" }, c.scoreLabel),
      questionResults(c.questions)),
    trendsCard(),
    followUps(c.questions));
}

export function renderSurvey() {
  ensureSurvey();
  const role = session.getRole();
  const tabs = [["take", "Take the survey"]];
  if (role === "Manager" || role === "HR") tabs.push(["department", role === "HR" ? "Department scorecard" : "Manager scorecard"]);
  if (role === "HR") tabs.push(["executive", "Executive scorecard"]);
  if (role === "HR" && surveyExtensions.hrParticipation) tabs.push(["participation", "Participation"]);
  if (!tabs.some(([key]) => key === view)) view = "take";
  const nav = tabs.length > 1 ? h("nav", { class: "review-subnav", "aria-label": "Survey views" },
    tabs.map(([key, label]) => btn(label, () => {
      view = key;
      if (key === "department" && role === "Manager" && !group) group = DEPARTMENTS[0].surveyGroup;
      render();
      document.getElementById("survey-view-" + key)?.focus({ preventScroll: true });
    }, "ghost", { id: "survey-view-" + key, "aria-current": view === key ? "page" : "false" }))) : null;
  let body;
  if (view === "department") body = departmentScorecard(role);
  else if (view === "executive") body = executiveScorecard();
  else if (view === "participation") body = surveyExtensions.hrParticipation(roundPicker(surveys.report(selectedRound)), selectedRound, redraw);
  else body = takeSurvey();
  return h("div", { class: "stack", id: "survey-screen" }, nav, body);
}

screens.survey = renderSurvey;
screens.surveyTiles = () => {
  ensureSurvey();
  // The summary tiles follow the latest survey, regardless of the role viewing it.
  const p = surveys.report(currentRound()).company.participation;
  return [
    ["Responses", p ? p.responded + " of " + p.invited : "Hidden"],
    ["Response rate", p ? p.rate + "%" : "Hidden"],
    ["Target", SURVEY_CONFIG.responseTarget + "%"],
    ["Days left", "5"],
  ];
};

session.onReviewChange((event) => {
  if (event.type !== "cleared") return;
  surveys.clearAll();
  rounds = []; view = "take"; selectedRound = null; group = null; trendId = null;
  drafts = new Map(); submitted = new Set(); comment = ""; error = "";
  actions = defaultActions(); seeded = new Set();
});
