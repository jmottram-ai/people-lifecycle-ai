import { validDate } from "./review-model.js";
import { session, ui, screens, render } from "./app.js";
import { h, segmented, area } from "./dom.js";
import { showAssist, cancelAssist, isLiveAi } from "./live-ai.js";
import { EMPLOYEES, departmentById, employeeById, formatDate } from "./data.js";
import { btn, employeeSelect } from "./reviews.js";
import { buildPdf } from "./pdf.js";
import { confirmSubmission, renderReceipt } from "./records.js";
import { newCoaching, followUpDate, validateCoaching, coachingDocument, checkTone, COACHING_NOTES_MAX } from "./coaching-model.js";

let selected = null;
let errors = {};
let submissionError = "";
let tone = null;

function currentId() {
  if (!selected) {
    const e = employeeById(ui.employeeId);
    selected = e && !e.additional ? e.id : EMPLOYEES[0].id;
  }
  return selected;
}

function redraw(focus) {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

function clearTone(d) {
  return tone && tone.employeeId === d.employeeId ? tone : null;
}

export function renderCoaching() {
  if (session.getRole() === "Employee") {
    return h("section", { class: "card stack review-screen" },
      h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Coaching"),
      h("p", { class: "muted" }, "Managers and HR document coaching conversations. Any coaching record sent to you appears in Your copies below."));
  }
  const id = currentId();
  const employee = employeeById(id);
  const d = session.readCoaching(id) || newCoaching(id);

  const errorText = (key) => errors[key]
    ? h("p", { class: "field-error", id: "coaching-" + key + "-error" }, errors[key])
    : null;
  const invalid = (key) => errors[key]
    ? { "aria-invalid": "true", "aria-describedby": "coaching-" + key + "-error" }
    : {};

  function persist() {
    d.followUp = followUpDate(d);
    session.saveCoaching(id, d);
  }

  const toneBox = h("div", { id: "coaching-tone", "aria-live": "polite" });
  function showTone() {
    const current = clearTone(d);
    if (!current) { toneBox.replaceChildren(); return; }
    toneBox.replaceChildren(h("div", { class: "callout stack-sm" },
      h("div", { class: "actions" },
        h("strong", {}, "Demo Mode tone check"),
        h("span", { class: "hint" }, "Suggestion · review before using")),
      current.findings.length
        ? h("ul", { class: "coaching-tone-list" }, current.findings.map((f) =>
            h("li", {}, h("strong", {}, "\"" + f.phrase + "\""), " — ", f.suggestion)))
        : h("p", {}, current.empty ? "Enter conversation notes to check their tone." : "No phrases to flag. Keep describing specific, observable actions.")));
  }

  const field = (key, label, control, extra = null) =>
    h("div", { class: "field" },
      h("label", { class: "field-label", for: "coaching-" + key }, label),
      control, extra, errorText(key));

  const count = h("span", { class: "hint", id: "coaching-notes-count" }, d.notes.length + " / 2,000 characters");
  const notes = area("coaching-notes", d.notes, (value) => {
    d.notes = value;
    count.textContent = value.length + " / 2,000 characters";
    tone = null;
    cancelAssist(toneBox);
    toneBox.replaceChildren();
    persist();
  }, {
    rows: 7, maxlength: COACHING_NOTES_MAX, required: true,
    placeholder: d.type === "Compliment"
      ? "What did the employee do well, and what was the impact?"
      : d.type === "Concern"
        ? "What was discussed, what needs to change, and what support was agreed?"
        : "Describe what happened during the conversation.",
    "aria-describedby": "coaching-notes-count" + (errors.notes ? " coaching-notes-error" : ""),
    "aria-invalid": errors.notes ? "true" : undefined,
  });

  const type = segmented("Type", [["Compliment", "Compliment"], ["Concern", "Concern"]], d.type, (value) => {
    d.type = value;
    delete errors.type;
    persist();
    redraw("coaching-type-" + value.toLowerCase());
  }, { id: "coaching-type", "aria-describedby": "coaching-type-help" });
  for (const b of type.querySelectorAll("button")) b.id = "coaching-type-" + b.dataset.value.toLowerCase();

  const picker = employeeSelect("coaching-employee", employee, (next) => {
    selected = next;
    errors = {};
    submissionError = "";
    tone = null;
    redraw("coaching-employee");
  });

  const date = h("input", {
    type: "date", id: "coaching-date", value: d.date, required: true, ...invalid("date"),
    onchange: (e) => { d.date = e.target.value; persist(); updateFollowUp(); },
  });
  const heldBy = h("input", {
    type: "text", id: "coaching-heldBy", value: d.heldBy, maxlength: 120, autocomplete: "off",
    oninput: (e) => { d.heldBy = e.target.value; persist(); },
  });
  const nextStep = h("input", {
    type: "text", id: "coaching-nextStep", value: d.nextStep, maxlength: 500, autocomplete: "off",
    oninput: (e) => { d.nextStep = e.target.value; persist(); },
  });
  const follow = h("select", {
    id: "coaching-followUp",
    ...(d.followUpChoice === "custom" ? {} : invalid("followUp")),
    onchange: (e) => {
      d.followUpChoice = e.target.value;
      delete errors.followUp;
      persist();
      redraw("coaching-followUp");
    },
  }, [["none", "None"], ["7", "7 days"], ["14", "14 days"], ["30", "30 days"], ["custom", "Custom date"]]
    .map(([value, label]) => h("option", { value, selected: d.followUpChoice === value }, label)));

  const followHint = h("p", { class: "hint", id: "coaching-followup-hint", "aria-live": "polite" });
  function updateFollowUp() {
    const value = followUpDate(d);
    followHint.textContent = value && validDate(value) && d.followUpChoice !== "custom"
      ? "Follow-up on " + formatDate(value) : "";
  }
  updateFollowUp();

  function submit(sendToEmployee) {
    submissionError = "";
    errors = validateCoaching(d);
    const keys = Object.keys(errors);
    if (keys.length) {
      redraw(keys[0] === "type" ? "coaching-type-compliment"
        : keys[0] === "followUp" ? "coaching-customDate" : "coaching-" + keys[0]);
      return;
    }
    try {
      persist();
      const final = {
        ...d,
        followUp: followUpDate(d),
        employee: employee.name,
        employeeId: employee.id,
        department: departmentById(employee.department).name,
        sentToEmployee: sendToEmployee,
      };
      final.document = coachingDocument(d, sendToEmployee);
      session.saveCoaching(id, final);
      const result = session.submitCoaching(id, { sendToEmployee, buildPdf });
      tone = null;
      errors = {};
      confirmSubmission(result);
      render();
      const receipt = document.getElementById("receipt-title");
      receipt?.focus({ preventScroll: true });
      receipt?.scrollIntoView({ block: "center" });
    } catch (e) {
      session.saveCoaching(id, d);
      submissionError = e.message || "The coaching record could not be submitted.";
      redraw("coaching-submit-error");
    }
  }

  function loadSample() {
    const type = d.type || "Compliment";
    Object.assign(d, type === "Compliment"
      ? {
          type,
          notes: employee.firstName + " prepared a clear handoff list before the weekly team meeting. The team resolved two open questions in that meeting.",
          nextStep: "Share the handoff list with the rest of the team.",
          followUpChoice: "14", customDate: "",
        }
      : {
          type,
          notes: "Two weekly updates were always late last month. We discussed a shared checklist and agreed to review the next two updates together.",
          nextStep: "Send weekly updates before Thursday's team meeting.",
          followUpChoice: "7", customDate: "",
        });
    errors = {};
    tone = null;
    persist();
    redraw("coaching-notes");
  }

  showTone();
  const form = h("form", { class: "card stack review-screen", id: "coaching-form", novalidate: true,
    onsubmit: (e) => e.preventDefault() },
    h("div", { class: "actions" },
      h("div", {},
        h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Coaching"),
        h("p", { class: "muted lead" }, "Document a positive check-in or an improvement conversation.")),
      h("div", { class: "button-row" },
        btn("Load sample notes", () => {
          if (d.notes.trim()) {
            confirmSample.hidden = false;
            confirmSample.querySelector("button")?.focus();
          } else loadSample();
        }, "ghost", { id: "coaching-sample" }),
        btn("Clear form", () => {
          session.discardCoaching(id);
          errors = {}; tone = null; submissionError = "";
          redraw("screen-title");
        }, "text-button", { id: "coaching-clear" }))),
    Object.keys(errors).length ? h("div", { class: "callout error", role: "alert" },
      h("p", {}, "Check these fields before submitting:"),
      h("ul", {}, Object.values(errors).map((message) => h("li", {}, message)))) : null,
    h("div", { class: "field" },
      h("span", { class: "field-label" }, "Type (required)"),
      type,
      h("p", { class: "hint", id: "coaching-type-help" },
        d.type === "Compliment" ? "Recognize something the employee did well."
          : d.type === "Concern" ? "Record an improvement conversation, including the support agreed."
            : "Choose Compliment for a positive check-in or Concern for improvement coaching."),
      errorText("type")),
    h("div", { class: "people-grid" },
      field("employee", "Employee (required)", picker,
        h("span", { class: "hint" }, departmentById(employee.department).name)),
      field("date", "Date (required)", date),
      field("heldBy", "Held by (optional)", heldBy),
      h("div", { class: "stack-sm" },
        field("followUp", "Follow-up", follow, followHint),
        d.followUpChoice === "custom"
          ? field("customDate", "Custom follow-up date", h("input", {
              type: "date", id: "coaching-customDate", value: d.customDate,
              min: d.date || undefined, ...invalid("followUp"),
              onchange: (e) => { d.customDate = e.target.value; persist(); },
            }))
          : null)),
    field("notes", "Conversation notes (required)", notes, count),
    h("div", { class: "stack-sm" },
      h("div", {}, btn("Check tone", () => {
        tone = { employeeId: id, findings: checkTone(d.notes), empty: !d.notes.trim() };
        showTone();
        if (isLiveAi() && d.notes.trim()) {
          showAssist(toneBox, "tone", d.notes, toneBox.firstElementChild);
        }
      }, "ghost", { id: "coaching-check-tone" })),
      toneBox),
    field("nextStep", "Agreed next step (optional)", nextStep),
    submissionError ? h("p", { class: "callout error", role: "alert", id: "coaching-submit-error", tabindex: "-1" }, submissionError) : null,
    h("p", { class: "muted" }, "A PDF will be created in this browser and delivered to the HR records inbox (stand-in). The form then clears. Nothing is sent to a server."),
    h("div", { class: "button-row submit-actions" },
      btn("Submit to HR", () => submit(false), "primary", { id: "coaching-submit" }),
      btn("Submit to HR and send to employee", () => submit(true), "ghost", { id: "coaching-submit-send" })));

  const confirmSample = h("div", { class: "callout stack-sm", hidden: true },
    h("p", {}, "Replace the current notes, next step and follow-up with sample notes?"),
    h("div", { class: "button-row" },
      btn("Replace with sample", loadSample, "primary"),
      btn("Cancel", () => { confirmSample.hidden = true; document.getElementById("coaching-sample")?.focus(); })));
  form.children[0].after(confirmSample);

  return h("div", { class: "stack" }, renderReceipt("coaching"), form);
}

screens.coaching = renderCoaching;
session.onReviewChange((event) => {
  if (event.type === "cleared") {
    selected = null; errors = {}; submissionError = ""; tone = null;
  }
});
