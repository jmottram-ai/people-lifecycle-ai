import { session, screens, render } from "./app.js";
import { h, area } from "./dom.js";
import { DEPARTMENTS } from "./data.js";
import {
  templates, TEMPLATE_NAMES, TEMPLATE_LIMITS, estimatedSeconds, estimateLabel, templateQuestions,
} from "./templates.js";
import { PREVIOUS_SURVEY_ACTIONS } from "./survey-defaults.js";
import { surveys } from "./survey-model.js";
import { btn } from "./reviews.js";

let templateId = "annual";
let section = "department:operations";
let editing = null; // question id or "new"
let confirmReset = false;
let message = "";
let error = "";

function redraw(focus) {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

function run(action, success, focus) {
  try {
    const before = templates.get(templateId).version;
    const after = action(session.getRole());
    editing = null;
    confirmReset = false;
    error = "";
    message = after && after.version === before ? "No changes to save." : success + " Template v" + templates.get(templateId).version + ".";
  } catch (e) {
    error = e.message;
    message = "";
  }
  redraw(error ? "template-error" : focus);
}

function sectionOptions(t) {
  if (t.id === "survey") return [["survey", "Survey questions"]];
  return [
    ...DEPARTMENTS.map((d) => ["department:" + d.id, "Department · " + d.name]),
    ["behavior", "Behaviors"],
    ["core", "Core values"],
    ["goals", "SMART goals"],
    ["feedback", "Feedback"],
  ];
}

function display(q) {
  if (section === "survey") return { main: q.text, sub: q.followUp
    ? "Follow-up: " + PREVIOUS_SURVEY_ACTIONS.find((a) => a.id === q.followUp).action
    : "Engagement question" };
  if (section === "goals") return { main: q.label, sub: q.prompt };
  return {
    main: q.manager,
    sub: "Self-review: " + q.self,
    top: section === "core" ? q.label.replace(/^Core value · /, "") : "",
  };
}

function editor(q) {
  const values = { ...(q || {}) };
  const controls = [];
  function textField(key, label, limit = TEMPLATE_LIMITS.text) {
    const id = "template-field-" + key;
    const input = limit <= 60
      ? h("input", { type: "text", id, value: values[key] || "", maxlength: limit, autocomplete: "off",
          oninput: (e) => { values[key] = e.target.value; } })
      : area(id, values[key] || "", (v) => {
          values[key] = v;
          count.textContent = v.length + " / " + limit;
        }, { rows: 2, maxlength: limit, "aria-describedby": id + "-count" });
    const count = h("span", { class: "hint", id: id + "-count" }, (values[key] || "").length + " / " + limit);
    controls.push(h("div", { class: "field" },
      h("label", { for: id, class: "field-label" }, label),
      input,
      limit <= 60 ? null : count));
  }

  let trend = "keep";
  let trendBox = null;
  if (section === "survey") {
    textField("text", "Survey question");
    const select = h("select", {
      id: "template-field-followUp",
      onchange: (e) => { values.followUp = e.target.value || null; },
    },
      h("option", { value: "", selected: !values.followUp }, "Not a follow-up"),
      PREVIOUS_SURVEY_ACTIONS.map((a) => h("option", { value: a.id, selected: values.followUp === a.id }, a.action)));
    controls.push(h("div", { class: "field" },
      h("label", { for: "template-field-followUp", class: "field-label" }, "Follow-up to the June 2026 survey"),
      select));
    if (q) {
      trendBox = h("fieldset", { class: "template-trend" },
        h("legend", {}, "If you changed the wording, how should results compare?"),
        [["keep", "Wording fix (keep trend)"], ["new", "New meaning (start new trend)"]].map(([value, label]) =>
          h("label", { class: "check-filter" },
            h("input", { type: "radio", name: "template-trend", value, checked: value === trend,
              onchange: () => { trend = value; } }), label)));
      controls.push(trendBox);
    } else {
      controls.push(h("p", { class: "hint" }, "A new question starts a new trend."));
    }
  } else if (section === "goals") {
    textField("label", "Field name", TEMPLATE_LIMITS.label);
    textField("prompt", "Prompt");
  } else {
    if (section === "core") {
      values.label = q ? q.label.replace(/^Core value · /, "") : "";
      textField("label", "Core value", TEMPLATE_LIMITS.label);
    }
    textField("manager", section === "feedback" ? "Manager wording" : "Manager wording (for example, Shares updates clearly.)");
    textField("self", section === "feedback" ? "Self-review wording" : "Self-review wording (for example, I share updates clearly.)");
  }

  const cancelId = q ? "template-edit-" + q.id : "template-add";
  return h("div", { class: "template-editor stack-sm" },
    controls,
    h("div", { class: "button-row" },
      btn("Save", () => run((role) => {
        if (section === "core" && !String(values.label || "").trim()) throw new Error("Core value is required.");
        return q
          ? templates.reword(templateId, section, q.id, values, role, trend)
          : templates.add(templateId, section, values, role);
      }, "Changes applied.", q ? "template-edit-" + q.id : "template-add"), "primary", { id: "template-save" }),
      btn("Cancel", () => { editing = null; error = ""; redraw(cancelId); }, "ghost", { id: "template-cancel" })));
}

export function openTemplates(id) {
  if (session.getRole() !== "HR") return;
  if (id && TEMPLATE_NAMES[id]) {
    templateId = id;
    section = id === "survey" ? "survey" : "department:operations";
  }
  editing = null;
  error = "";
  message = "";
}

export function renderTemplates() {
  if (session.getRole() !== "HR") {
    return h("section", { class: "card" }, h("p", {}, "Only HR can edit templates."));
  }
  const t = templates.get(templateId);
  if (!t.sections[section]) section = Object.keys(t.sections)[0];
  const list = t.sections[section];
  const department = section.startsWith("department:") ? section.slice(11) : "operations";

  const picker = h("select", {
    id: "template-select",
    onchange: (e) => {
      openTemplates(e.target.value);
      redraw("template-select");
    },
  }, Object.entries(TEMPLATE_NAMES).map(([id, name]) =>
    h("option", { value: id, selected: id === templateId },
      (id === "survey" ? name : name + " review") + " · Template v" + templates.get(id).version)));

  const sectionPicker = h("select", {
    id: "template-section",
    onchange: (e) => {
      section = e.target.value;
      editing = null;
      error = "";
      message = "";
      redraw("template-section");
    },
  }, sectionOptions(t).map(([id, name]) =>
    h("option", { value: id, selected: id === section }, id === "survey" ? name : name + " (" + t.sections[id].length + ")")));

  const retired = t.retired.filter((r) => r.section === section).reverse();
  const maxSeconds = t.id === "survey" ? estimatedSeconds(t)
    : Math.max(...DEPARTMENTS.map((d) => estimatedSeconds(t, d.id)));
  const minSeconds = t.id === "survey" ? maxSeconds
    : Math.min(...DEPARTMENTS.map((d) => estimatedSeconds(t, d.id)));

  return h("section", { class: "card stack review-screen", id: "templates-panel" },
    h("div", { class: "actions" },
      h("div", {},
        h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Templates"),
        h("p", { class: "muted lead" }, "Changes save as a new version for this visit. Forms already open keep their version.")),
      h("span", { class: "tag-info", id: "template-version" }, "Template v" + t.version)),
    h("div", { class: "people-grid desktop-two" },
      h("div", { class: "field" }, h("label", { for: "template-select", class: "field-label" }, "Template"), picker),
      h("div", { class: "field" }, h("label", { for: "template-section", class: "field-label" }, "Section"), sectionPicker)),
    h("p", { class: "muted", id: "template-estimate" },
      (t.id === "survey" ? t.sections.survey.length : templateQuestions(t, department).length) +
      (t.id === "survey" ? " survey questions" : " rating questions") + " · " +
      estimateLabel(estimatedSeconds(t, department)) +
      (minSeconds !== maxSeconds && !section.startsWith("department:") ? " for Operations; other departments differ" : "")),
    message ? h("p", { class: "callout success", role: "status" }, message) : null,
    error ? h("p", { class: "callout error", role: "alert", id: "template-error", tabindex: "-1" }, error) : null,
    h("ol", { class: "template-list" }, list.map((q, i) => {
      const shown = display(q);
      return h("li", { class: "template-item", "data-question": q.id },
        h("div", { class: "template-item-head" },
          h("span", { class: "template-number", "aria-hidden": "true" }, String(i + 1)),
          h("div", { class: "template-content" },
            shown.top ? h("span", { class: "section-kicker" }, shown.top) : null,
            h("p", { class: "wrap-text" }, h("strong", {}, shown.main)),
            h("p", { class: "muted wrap-text" }, shown.sub))),
        editing === q.id ? editor(q) :
          h("div", { class: "button-row template-actions" },
            btn("Move up", () => run((role) => templates.move(templateId, section, q.id, -1, role), "Moved up.",
              i - 1 === 0 ? "template-down-" + q.id : "template-up-" + q.id),
              "ghost", { id: "template-up-" + q.id, disabled: i === 0 || editing !== null, "aria-label": "Move up: " + shown.main }),
            btn("Move down", () => run((role) => templates.move(templateId, section, q.id, 1, role), "Moved down.",
              i + 1 === list.length - 1 ? "template-up-" + q.id : "template-down-" + q.id),
              "ghost", { id: "template-down-" + q.id, disabled: i === list.length - 1 || editing !== null, "aria-label": "Move down: " + shown.main }),
            btn("Reword", () => {
              editing = q.id; error = ""; message = "";
              redraw(null);
              document.querySelector(".template-editor input, .template-editor textarea")?.focus();
            }, "ghost", { id: "template-edit-" + q.id, disabled: editing !== null, "aria-label": "Reword: " + shown.main }),
            btn("Retire", () => run((role) => templates.retire(templateId, section, q.id, role), "Retired.", "template-add"),
              "ghost", { id: "template-retire-" + q.id, disabled: list.length <= 1 || editing !== null,
                "aria-label": "Retire: " + shown.main,
                title: list.length <= 1 ? "Each section must keep at least one question." : undefined })));
    })),
    list.length <= 1 ? h("p", { class: "hint" }, "Each section must keep at least one question.") : null,
    editing === "new" ? editor(null) :
      h("div", {}, btn(section === "goals" ? "Add goal field" : "Add question", () => {
        editing = "new"; error = ""; message = "";
        redraw(null);
        document.querySelector(".template-editor input, .template-editor textarea")?.focus();
      }, "primary", { id: "template-add", disabled: editing !== null })),
    retired.length ? h("details", { class: "template-retired" },
      h("summary", {}, "Retired or ended · " + retired.length),
      h("ul", {}, retired.map((r) => h("li", {},
        display(r.item).main + " · " + r.reason + " in Template v" + r.version)))) : null,
    h("div", { class: "template-reset" },
      confirmReset
        ? h("div", { class: "callout stack-sm" },
            h("p", {}, "Reset " + (t.id === "survey" ? "the engagement survey" : "the " + t.name.toLowerCase() + " review") +
              " to its default questions? This creates a new version for new forms."),
            h("div", { class: "button-row" },
              btn("Confirm reset", () => run((role) => templates.reset(templateId, role), "Default template restored.", "template-reset"), "primary"),
              btn("Cancel", () => { confirmReset = false; redraw("template-reset"); }, "ghost", { id: "template-reset-cancel" })))
        : btn("Reset to default template", () => {
            confirmReset = true; editing = null;
            redraw("template-reset-cancel");
          }, "ghost", { id: "template-reset" })));
}

export function templateTiles() {
  const t = templates.get(templateId);
  return [
    ["Template", t.name],
    ["Version", "Template v" + t.version],
    ["Questions", String(t.id === "survey" ? t.sections.survey.length : templateQuestions(t, "operations").length),
      t.id === "survey" ? undefined : "Operations"],
    ["Estimated time", estimateLabel(estimatedSeconds(t, "operations"))],
  ];
}

screens.templates = renderTemplates;
screens.templateTiles = templateTiles;

session.onReviewChange((event) => {
  if (event.type === "cleared") {
    templates.clearAll();
    surveys.clearAll();
    editing = null;
    confirmReset = false;
    message = "";
    error = "";
  }
});
