// Executive Branch & Department Rollup and Manager Action Plans screen.
import { session, screens, render } from "./app.js";
import { h } from "./dom.js";
import { formatDate } from "./data.js";
import { btn } from "./reviews.js";
import { scheduler } from "./schedule.js";
import { surveys } from "./survey-model.js";
import { ensureSurvey } from "./survey-view.js";
import { buildRollup } from "./rollup-model.js";
import { ACTION_STATUSES, OWNER_ROLES, actionPlans, suggestActionPlan } from "./action-plans-model.js";
import { isLiveAi, requestLive } from "./live-ai.js";

let rollupMode = "branch";
let statusFilter = "All";
let draft = {
  sourceKey: "",
  sourceKind: "Survey theme",
  sourceLabel: "",
  title: "",
  ownerRole: "Branch Manager",
  targetDate: "2027-02-05",
  status: "Open",
};
let formError = "";
let formNotice = "";
let aiBusy = false;

function redraw(focusId) {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

function latestSurveyReport() {
  ensureSurvey();
  const list = surveys.reports();
  return list[list.length - 1];
}

function currentRollup() {
  const inbox = session.getRole() === "Employee" ? [] : session.readInbox();
  return buildRollup({
    scheduler,
    surveyReport: latestSurveyReport(),
    inbox,
    mode: rollupMode,
  });
}

function statusChipClass(status) {
  if (status === "Done") return "tag-done";
  if (status === "In Progress") return "tag-info";
  return "tag-gap";
}

function seedDraftFromSource(kind, label, ownerRole) {
  const suggestion = suggestActionPlan({ sourceKind: kind, sourceLabel: label, ownerRole });
  draft = {
    sourceKey: kind + "|" + label,
    sourceKind: kind,
    sourceLabel: label,
    title: suggestion.title,
    ownerRole: suggestion.ownerRole,
    targetDate: suggestion.targetDate,
    status: "Open",
  };
  formError = "";
  formNotice = "Drafted a Demo Mode action plan for '" + label + "'. Review or edit before adding.";
  redraw("action-title");
  document.getElementById("action-plans-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function handleSuggest() {
  const label = draft.sourceLabel.trim() || "Cross-team response speed";
  const kind = draft.sourceKind || "Survey theme";
  const demo = suggestActionPlan({ sourceKind: kind, sourceLabel: label, ownerRole: draft.ownerRole });
  draft.title = demo.title;
  draft.ownerRole = demo.ownerRole;
  draft.targetDate = demo.targetDate;
  formError = "";

  if (!isLiveAi()) {
    formNotice = "Demo Mode suggestion ready (deterministic). Edit any field and click Add action item.";
    redraw("action-title");
    return;
  }

  aiBusy = true;
  formNotice = "Getting a Live AI action plan draft (Demo Mode draft pre-filled)…";
  redraw("action-suggest-btn");
  try {
    const promptText = kind + ": " + label + "\nOwner role: " + draft.ownerRole + "\nTarget date: " + draft.targetDate;
    const answer = await requestLive("actionPlan", promptText);
    const cleaned = answer.replace(/\s+/g, " ").trim().slice(0, 280);
    if (cleaned) {
      draft.title = cleaned;
      formNotice = "Live AI suggestion ready · review before adding.";
    } else {
      formNotice = "Live AI returned an empty draft; kept Demo Mode suggestion.";
    }
  } catch {
    formNotice = "Live AI unavailable, showing Demo Mode suggestion.";
  } finally {
    aiBusy = false;
    redraw("action-title");
  }
}

function rollupTable(rollup) {
  return h("div", { class: "rollup-table-wrap" },
    h("table", { class: "people-table rollup-table", role: "table" },
      h("thead", { role: "rowgroup" },
        h("tr", { role: "row" },
          ["Branch / Group", "Review completion", "Coaching cadence", "Survey participation & themes", "Action"].map((col) =>
            h("th", { scope: "col", role: "columnheader" }, col)))),
      h("tbody", { role: "rowgroup" },
        rollup.rows.map((row) => {
          const onTimeText = row.reviews.onTimeRate === null ? "No rated reviews" : row.reviews.onTimeRate + "% on time";
          const surveyCell = row.survey.hidden
            ? h("div", { class: "stack-xs" },
                h("span", { class: "rollup-hidden-chip" }, "Hidden (<" + rollup.minResponses + " responses)"),
                h("span", { class: "hint" }, "Protected to keep small groups anonymous"))
            : h("div", { class: "stack-xs" },
                h("strong", {}, row.survey.responded + " of " + row.survey.invited + " (" + row.survey.rate + "%) · " + (row.survey.average !== null ? row.survey.average.toFixed(1) + "/5" : "–")),
                row.survey.focusTheme
                  ? h("span", { class: "hint" }, "Focus: " + row.survey.focusTheme.label + " (" + row.survey.focusTheme.average.toFixed(1) + ")")
                  : null,
                row.survey.strengthTheme
                  ? h("span", { class: "hint" }, "Strength: " + row.survey.strengthTheme.label + " (" + row.survey.strengthTheme.average.toFixed(1) + ")")
                  : null);

          const actionSource = !row.survey.hidden && row.survey.focusTheme
            ? { kind: "Survey theme", label: row.survey.focusTheme.label }
            : { kind: "Coaching trend", label: row.coaching.topTrend };

          return h("tr", { role: "row", "data-rollup-row": row.id },
            h("td", { role: "cell", "data-label": "Branch / Group" },
              h("strong", {}, row.name),
              h("div", { class: "hint" }, row.scope + " · " + row.reviews.employees + " people")),
            h("td", { role: "cell", "data-label": "Review completion" },
              h("strong", {}, row.reviews.completionRate + "%"),
              h("div", { class: "hint" }, row.reviews.completedEmployees + " of " + row.reviews.employees + " · " + onTimeText)),
            h("td", { role: "cell", "data-label": "Coaching cadence" },
              h("strong", {}, row.coaching.perMonth + " / mo"),
              h("div", { class: "hint" }, row.coaching.cadenceLabel + " · " + row.coaching.topTrend)),
            h("td", { role: "cell", "data-label": "Survey participation & themes" }, surveyCell),
            h("td", { role: "cell", "data-label": "Action" },
              btn("Create action", () => seedDraftFromSource(actionSource.kind, actionSource.label, row.ownerRole), "ghost", {
                "data-create-action": row.id,
              })));
        }))));
}

function rollupCards(rollup) {
  return h("div", { class: "rollup-cards", id: "rollup-cards" },
    rollup.rows.map((row) => {
      const onTimeText = row.reviews.onTimeRate === null ? "No rated" : row.reviews.onTimeRate + "% on time";
      const actionSource = !row.survey.hidden && row.survey.focusTheme
        ? { kind: "Survey theme", label: row.survey.focusTheme.label }
        : { kind: "Coaching trend", label: row.coaching.topTrend };

      return h("article", { class: "rollup-card" + (row.survey.hidden ? " rollup-card-protected" : ""), "data-rollup-card": row.id },
        h("div", { class: "rollup-card-top" },
          h("div", {},
            h("strong", { class: "rollup-card-title" }, row.name),
            h("div", { class: "hint" }, row.scope + " · " + row.reviews.employees + " people")),
          row.survey.hidden
            ? h("span", { class: "rollup-hidden-chip" }, "Hidden (<" + rollup.minResponses + " responses)")
            : h("span", { class: "tag-done" }, row.survey.rate + "% survey")),
        h("div", { class: "rollup-card-grid" },
          h("div", { class: "rollup-metric" },
            h("span", { class: "rollup-metric-k" }, "Reviews"),
            h("span", { class: "rollup-metric-v" }, row.reviews.completionRate + "%"),
            h("span", { class: "hint" }, onTimeText)),
          h("div", { class: "rollup-metric" },
            h("span", { class: "rollup-metric-k" }, "Coaching"),
            h("span", { class: "rollup-metric-v" }, row.coaching.perMonth + " / mo"),
            h("span", { class: "hint" }, row.coaching.cadenceLabel)),
          h("div", { class: "rollup-metric rollup-metric-wide" },
            h("span", { class: "rollup-metric-k" }, "Anonymous survey & themes"),
            row.survey.hidden
              ? h("span", { class: "hint" }, "Hidden to protect small groups (<" + rollup.minResponses + " responses).")
              : h("span", { class: "hint" },
                  row.survey.responded + " of " + row.survey.invited + " (" + (row.survey.average !== null ? row.survey.average.toFixed(1) + "/5" : "–") + ") · Focus: " +
                  (row.survey.focusTheme ? row.survey.focusTheme.label : "None"))),
          h("div", { class: "rollup-metric rollup-metric-wide" },
            h("span", { class: "rollup-metric-k" }, "Coaching trend"),
            h("span", { class: "hint" }, row.coaching.topTrend))),
        h("div", { class: "rollup-card-actions" },
          btn("Create action", () => seedDraftFromSource(actionSource.kind, actionSource.label, row.ownerRole), "ghost")));
    }));
}

function actionPlansSection(rollup) {
  const sources = rollup.sources;
  if (!draft.sourceLabel && sources.length) {
    draft.sourceKind = sources[0].kind;
    draft.sourceLabel = sources[0].label;
    draft.sourceKey = sources[0].kind + "|" + sources[0].label;
  }

  const allCounts = actionPlans.counts();
  const visibleItems = actionPlans.list(statusFilter);

  const sourceSelect = h("select", {
    id: "action-source",
    onchange: (e) => {
      const val = e.target.value;
      const [kind, label] = val.split("|");
      draft.sourceKey = val;
      draft.sourceKind = kind || "Survey theme";
      draft.sourceLabel = label || "";
    },
  }, sources.map((s) => {
    const key = s.kind + "|" + s.label;
    return h("option", { value: key, selected: draft.sourceKey === key }, s.kind + ": " + s.label);
  }));

  const titleInput = h("input", {
    id: "action-title",
    type: "text",
    maxlength: "280",
    value: draft.title,
    placeholder: "e.g., Review open handoffs in weekly branch standup and track 24h SLA",
    oninput: (e) => { draft.title = e.target.value; },
  });

  const ownerSelect = h("select", {
    id: "action-owner",
    onchange: (e) => { draft.ownerRole = e.target.value; },
  }, OWNER_ROLES.map((r) => h("option", { value: r, selected: draft.ownerRole === r }, r)));

  const dateInput = h("input", {
    id: "action-target-date",
    type: "date",
    value: draft.targetDate,
    onchange: (e) => { draft.targetDate = e.target.value; },
  });

  const statusSelect = h("select", {
    id: "action-status",
    onchange: (e) => { draft.status = e.target.value; },
  }, ACTION_STATUSES.map((s) => h("option", { value: s, selected: draft.status === s }, s)));

  const filterButtons = ["All", ...ACTION_STATUSES].map((st) => {
    const count = st === "All" ? allCounts.total : st === "Open" ? allCounts.open : st === "In Progress" ? allCounts.inProgress : allCounts.done;
    return btn(st + " · " + count, () => {
      statusFilter = st;
      redraw("action-filter-" + st.toLowerCase().replace(/\s+/g, "-"));
    }, statusFilter === st ? "ghost active" : "ghost", {
      id: "action-filter-" + st.toLowerCase().replace(/\s+/g, "-"),
      "aria-pressed": String(statusFilter === st),
    });
  });

  return h("section", { class: "card stack", id: "action-plans-card" },
    h("div", { class: "card-head" },
      h("div", {},
        h("h3", { class: "panel-title" }, "Manager Action Plans"),
        h("p", { class: "muted" }, "Turn any survey theme or coaching trend into a tracked action item for this session. Reviews, coaching records, and surveys stay unaffected."))),

    h("div", { class: "action-form-grid" },
      h("div", { class: "field action-form-wide" },
        h("label", { class: "field-label", for: "action-source" }, "Linked survey theme or coaching trend"),
        sourceSelect),
      h("div", { class: "field action-form-wide" },
        h("label", { class: "field-label", for: "action-title" }, "Action title / plan"),
        titleInput),
      h("div", { class: "field" },
        h("label", { class: "field-label", for: "action-owner" }, "Owner role"),
        ownerSelect),
      h("div", { class: "field" },
        h("label", { class: "field-label", for: "action-target-date" }, "Target date"),
        dateInput),
      h("div", { class: "field" },
        h("label", { class: "field-label", for: "action-status" }, "Status"),
        statusSelect)),

    formError ? h("p", { class: "callout warn", role: "alert", id: "action-form-error" }, formError) : null,
    formNotice ? h("p", { class: "callout", role: "status", id: "action-form-notice" }, formNotice) : null,

    h("div", { class: "button-row" },
      btn(aiBusy ? "Drafting…" : isLiveAi() ? "Suggest action plan (Live AI)" : "Suggest action plan (Demo Mode)", () => {
        if (!aiBusy) handleSuggest();
      }, "ghost", { id: "action-suggest-btn", disabled: aiBusy }),
      btn("Add action item", () => {
        try {
          actionPlans.add({
            title: draft.title,
            sourceKind: draft.sourceKind,
            sourceLabel: draft.sourceLabel,
            ownerRole: draft.ownerRole,
            targetDate: draft.targetDate,
            status: draft.status,
          });
          draft.title = "";
          draft.status = "Open";
          formError = "";
          formNotice = "Action item added to this session's tracker.";
          redraw("action-title");
        } catch (err) {
          formError = err.message || "Could not add action item.";
          redraw("action-title");
        }
      }, "primary", { id: "action-add-btn" })),

    h("div", { class: "button-row", role: "group", "aria-label": "Filter action plans by status" }, filterButtons),

    visibleItems.length
      ? h("div", { class: "action-list", id: "action-list" },
          visibleItems.map((item) =>
            h("article", { class: "action-item", "data-action-id": item.id, "data-action-status": item.status },
              h("div", { class: "action-item-main" },
                h("div", { class: "action-item-meta" },
                  h("span", { class: "action-source-chip" }, item.sourceKind + " · " + item.sourceLabel),
                  h("span", { class: statusChipClass(item.status) }, item.status)),
                h("p", { class: "action-item-title wrap-text" }, item.title),
                h("p", { class: "hint" }, "Owner: " + item.ownerRole + " · Target: " + formatDate(item.targetDate))),
              h("div", { class: "action-item-controls" },
                h("label", { class: "sr-only", for: "status-" + item.id }, "Status for " + item.title),
                h("select", {
                  id: "status-" + item.id,
                  "aria-label": "Status for " + item.title,
                  onchange: (e) => {
                    actionPlans.setStatus(item.id, e.target.value);
                    redraw("status-" + item.id);
                  },
                }, ACTION_STATUSES.map((st) => h("option", { value: st, selected: item.status === st }, st)))))))
      : h("p", { class: "muted" }, "No action items in this status."));
}

export function renderRollup() {
  const rollup = currentRollup();
  return h("div", { class: "stack review-screen", id: "rollup-screen" },
    h("section", { class: "card stack", id: "branch-rollup-card" },
      h("div", { class: "card-head rollup-head" },
        h("div", {},
          h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Branch & Department Rollup"),
          h("p", { class: "muted" }, "Executive view of review completion, coaching cadence, and anonymous survey participation across Northvale Works.")),
        h("div", { class: "button-row", role: "group", "aria-label": "Rollup grouping" },
          btn("By Branch", () => { rollupMode = "branch"; redraw("rollup-mode-branch"); }, rollupMode === "branch" ? "ghost active" : "ghost", {
            id: "rollup-mode-branch", "aria-pressed": String(rollupMode === "branch"),
          }),
          btn("By Department", () => { rollupMode = "department"; redraw("rollup-mode-department"); }, rollupMode === "department" ? "ghost active" : "ghost", {
            id: "rollup-mode-department", "aria-pressed": String(rollupMode === "department"),
          }))),
      rollup.hasHiddenGroups
        ? h("p", { class: "hint survey-privacy-note", id: "rollup-privacy-note" }, rollup.privacyNote)
        : null,
      rollupTable(rollup),
      rollupCards(rollup)),
    actionPlansSection(rollup));
}

screens.rollup = renderRollup;
screens.rollupTiles = () => {
  const rollup = currentRollup();
  const c = actionPlans.counts();
  const surveyRate = rollup.company.survey.participation ? rollup.company.survey.participation.rate + "%" : "Hidden";
  return [
    ["Review completion", rollup.company.reviews.completionRate + "%", rollup.company.reviews.completedEmployees + " of " + rollup.company.reviews.employees + " employees"],
    ["Coaching cadence", rollup.company.coaching.perMonth + " / mo", rollup.company.coaching.checkIns90d + " check-ins (90d)"],
    ["Survey participation", surveyRate, rollup.hiddenCount + " small group protected"],
    ["Active action plans", String(c.open + c.inProgress), c.done + " done this session"],
  ];
};

session.onReviewChange((event) => {
  if (event.type !== "cleared") return;
  actionPlans.reset();
  rollupMode = "branch";
  statusFilter = "All";
  draft = {
    sourceKey: "",
    sourceKind: "Survey theme",
    sourceLabel: "",
    title: "",
    ownerRole: "Branch Manager",
    targetDate: "2027-02-05",
    status: "Open",
  };
  formError = "";
  formNotice = "";
  aiBusy = false;
});
