import { session, screens, render } from "./app.js";
import { h } from "./dom.js";
import { DEPARTMENTS } from "./data.js";
import { btn } from "./reviews.js";
import { surveys, NO_DEPARTMENT } from "./survey-model.js";
import { SURVEY_CONFIG, surveyExtensions } from "./survey-view.js";
import { formatTimestamp } from "./pdf.js";

let preview = null;
let log = [];
let targetError = "";
let message = "";

export function reminderFor(group) {
  const departments = DEPARTMENTS.filter((d) => !group || d.surveyGroup === group);
  const count = departments.reduce((n, d) => n + d.headcount, 0);
  return {
    audience: group ? "To: " + group + " team (" + count + " people)" : "To: Everyone at Northvale Works (" + count + " people)",
    recipient: group || "Everyone",
    subject: "Reminder: engagement survey closes Jan 8",
    body: "Hi team, our engagement survey is open until Jan 8. Your answers are anonymous and help us decide what to improve. Thank you to everyone who has already responded.",
  };
}

function gauge(rate) {
  const fill = h("div", { class: "participation-fill" + (rate < SURVEY_CONFIG.responseTarget ? " below" : "") });
  fill.style.width = Math.min(100, Math.max(0, rate)) + "%";
  const line = h("div", { class: "participation-target" });
  line.style.left = SURVEY_CONFIG.responseTarget + "%";
  return h("div", {
    class: "participation-bar", role: "img",
    "aria-label": rate + "% responded; target " + SURVEY_CONFIG.responseTarget + "%",
  }, fill, line);
}

function status(rate) {
  const diff = SURVEY_CONFIG.responseTarget - rate;
  if (diff > 0) return h("span", { class: "tag-gap fit" }, diff === 1 ? "1 point below target" : diff + " points below target");
  return h("span", { class: "tag-done fit" }, "On target");
}

let redrawCurrent = null;
function openPreview(group) {
  if (session.getRole() !== "HR") return;
  preview = reminderFor(group);
  message = "";
  render();
  const el = document.getElementById("reminder-title");
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "center" });
}

function participation(picker, roundId, redraw) {
  if (session.getRole() !== "HR") return null;
  redrawCurrent = redraw;
  const report = surveys.report(roundId);
  const p = report.company.participation;
  const latest = surveys.reports().at(-1).id === roundId;

  const target = h("input", {
    type: "number", id: "participation-target", min: "50", max: "100", step: "1",
    value: String(SURVEY_CONFIG.responseTarget),
    "aria-describedby": targetError ? "participation-target-error" : "participation-target-help",
    "aria-invalid": targetError ? "true" : undefined,
    onchange: (e) => {
      if (session.getRole() !== "HR") return;
      const value = Number(e.target.value);
      if (e.target.value.trim() === "" || !Number.isInteger(value) || value < 50 || value > 100) {
        targetError = "Enter a whole number from 50 to 100.";
      } else {
        SURVEY_CONFIG.responseTarget = value;
        targetError = "";
      }
      redrawCurrent("participation-target");
    },
  });

  const previewPanel = preview ? h("section", { class: "card stack reminder-preview", id: "reminder-preview" },
    h("h3", { id: "reminder-title", tabindex: "-1", class: "panel-title" }, "Simulated reminder · nothing is sent"),
    h("p", {}, h("strong", {}, preview.audience)),
    h("p", {}, h("strong", {}, "Subject: "), preview.subject),
    h("p", {}, preview.body),
    h("div", { class: "button-row" },
      btn("Send simulated reminder", () => {
        if (session.getRole() !== "HR" || !preview) return;
        log.unshift({ time: new Date().toISOString(), recipient: preview.recipient, round: report.version });
        message = "Simulated reminder recorded. Nothing was sent.";
        preview = null;
        render();
        document.getElementById("reminder-log-title")?.focus();
      }, "primary", { id: "reminder-send" }),
      btn("Cancel", () => {
        preview = null;
        render();
        document.getElementById("screen-title")?.focus();
      }, "ghost", { id: "reminder-cancel" }))) : null;

  return h("div", { class: "stack review-screen", id: "participation-screen" },
    h("section", { class: "card stack" },
      h("div", { class: "actions" },
        h("div", {},
          h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Survey participation"),
          h("p", { class: "muted lead" }, "5 days left · closes Jan 8, 2027")),
        latest ? btn("Send reminder to everyone", () => openPreview(null), "primary", { id: "reminder-everyone" }) : null),
      picker,
      h("div", { class: "participation-summary" },
        h("div", {},
          h("div", { class: "participation-rate", id: "participation-rate" }, p ? p.rate + "%" : "Hidden"),
          h("p", { id: "participation-count" }, p ? p.responded + " of " + p.invited + " responded" : "Overall participation is hidden to protect anonymity."),
          p ? status(p.rate) : null),
        h("div", { class: "field participation-target-field" },
          h("label", { for: "participation-target", class: "field-label" }, "Target (%)"),
          target,
          h("span", { class: "hint", id: "participation-target-help" }, "50–100%, whole numbers"),
          targetError ? h("p", { class: "field-error", id: "participation-target-error", role: "alert" }, targetError) : null)),
      p ? gauge(p.rate) : null,
      h("p", { class: "hint" }, "The vertical line marks the target: " + SURVEY_CONFIG.responseTarget + "%. Overall participation counts everyone who responded."),
      message ? h("p", { class: "callout success", role: "status" }, message) : null),
    previewPanel,
    h("section", { class: "card stack" },
      h("h3", { class: "panel-title" }, "By department"),
      h("div", { class: "participation-list" }, report.groups.filter((g) => g.name !== NO_DEPARTMENT).map((g, i) => {
        const invited = DEPARTMENTS.filter((d) => d.surveyGroup === g.name).reduce((n, d) => n + d.headcount, 0);
        const done = !g.hidden && g.participation.rate >= 100;
        return h("article", { class: "participation-row", "data-participation-group": g.name },
          h("div", { class: "participation-name" },
            h("strong", {}, g.name),
            h("span", { class: "hint" }, invited + " people")),
          h("div", { class: "stack-sm" },
            g.hidden
              ? h("p", { class: "muted" }, "Participation hidden to protect anonymity")
              : [
                  h("div", { class: "actions" },
                    h("strong", {}, g.participation.responded + " of " + g.participation.invited + " · " + g.participation.rate + "%"),
                    g.participation.rate < SURVEY_CONFIG.responseTarget
                      ? h("span", { class: "tag-gap fit" }, "Below target")
                      : h("span", { class: "tag-done fit" }, "On target")),
                  gauge(g.participation.rate),
                ]),
          latest ? btn(done ? "Everyone has responded" : "Send reminder", () => openPreview(g.name), "ghost", {
            id: "reminder-group-" + i, disabled: done,
            "aria-label": done ? g.name + ": everyone has responded" : "Send reminder to " + g.name,
          }) : null);
      })),
      h("p", { class: "hint" }, "Responses from people who prefer not to give a department are included in overall participation and are not shown separately here.")),
    h("section", { class: "card stack", id: "reminder-log" },
      h("h3", { id: "reminder-log-title", tabindex: "-1", class: "panel-title" }, "Reminder log"),
      log.length
        ? h("ul", { class: "notice-list" }, log.map((entry) => h("li", { class: "actions" },
            h("span", {}, entry.recipient),
            h("span", { class: "muted" }, formatTimestamp(entry.time)),
            h("span", { class: "tag-info" }, "Simulated"))))
        : h("p", { class: "muted" }, "No reminders this session.")));
}

surveyExtensions.hrParticipation = participation;
session.onReviewChange((event) => {
  if (event.type !== "cleared") return;
  preview = null; log = []; targetError = ""; message = "";
  SURVEY_CONFIG.responseTarget = 80;
});
