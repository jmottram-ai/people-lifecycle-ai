import { createDraft, createSample, selectedTemplate } from "./review-session.js";
import { estimateLabel, estimatedSeconds, templateQuestions } from "./templates.js";
import { session, ui, currentEmployee, screens, refreshTiles, render } from "./app.js";
import { h, segmented, area } from "./dom.js";
import { showAssist, cancelAssist } from "./live-ai.js";
import { CYCLES, DEPARTMENTS, EMPLOYEES, ROSTER, departmentById, formatDate } from "./data.js";
import { questionText, ratingText, RATINGS, NOT_OBSERVED } from "./questions.js";
import {
  SIDE_NAMES,
  emptyGoal, isAnswered, goalIsEmpty, isComplete, canAdvance,
  reviewStatus, reviewQuestions, reviewGoalFields, reviewFeedback, reviewTemplate, finishStep, checkGoal, coreDescription, compareReviews,
} from "./review-model.js";

// Other review screens (side-by-side) register here.
export const reviewExtensions = { comparison: null, receipt: () => null };

let selected = "manager";
const activeByRole = {};
let confirmation = null;
let notice = null;

export function btn(label, onclick, cls = "ghost", attrs = {}) {
  return h("button", { type: "button", class: cls, onclick, ...attrs }, label);
}

export function contextMeta(employee, cycle) {
  const d = departmentById(employee.department);
  const item = (label, value) => h("div", {}, h("dt", {}, label + ":"), h("dd", {}, value));
  return h("dl", { class: "meta-list" },
    item("Employee", employee.name),
    item("Department", d.name),
    item("Manager", d.manager),
    item("Review period", CYCLES[cycle].label));
}

export function go(next) {
  const role = session.getRole();
  if (next) activeByRole[role] = next;
  else delete activeByRole[role];
  confirmation = null;
  render();
  focusScreen();
}

export function focusScreen(id = "screen-title") {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus({ preventScroll: true });
  const target = el.closest(".review-screen") || el;
  target.scrollIntoView({ block: "start" });
}

function rerender(focusId) {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

export function clearReviewNotice() { notice = null; }
export function setReviewNotice(text) { notice = text; }

function allowed(role, side) {
  if (role === "Employee") return side === "self";
  return ["self", "manager", "both"].includes(side);
}

function modeFor(role) {
  if (role === "Employee") return "self";
  return selected;
}

function draft(employee, side, cycle = ui.cycle) {
  return session.readReview(employee.id, cycle, side);
}

function labeled(id, label, control, hint) {
  return h("div", { class: "field" },
    h("label", { class: "field-label", for: id }, label),
    hint ? h("span", { class: "field-hint", id: id + "-hint" }, hint) : null,
    control);
}

function described(id, hint) {
  return hint ? { "aria-describedby": id + "-hint" } : {};
}

function choice(id, label, options, current, onChange) {
  return h("div", { class: "field" },
    h("span", { class: "field-label" }, label),
    segmented(label, options, current, (v) => {
      onChange(v);
      confirmation = null;
      notice = null;
      rerender(id + "-" + v);
    }, { id }));
}

export function employeeSelect(id, employee, onChange, all = false) {
  const people = all ? ROSTER : [...EMPLOYEES, ...(employee.additional ? [employee] : [])];
  const select = h("select", { id, onchange: (e) => onChange(e.target.value) },
    DEPARTMENTS.map((d) => h("optgroup", { label: d.name },
      people.filter((e) => e.department === d.id).map((e) =>
        h("option", { value: e.id, selected: e.id === employee.id }, e.name)))));
  select.value = employee.id;
  return select;
}

function setup() {
  const role = session.getRole();
  const employee = currentEmployee();
  const department = departmentById(employee.department);
  const cycle = CYCLES[ui.cycle];
  const self = draft(employee, "self");
  const manager = draft(employee, "manager");
  const mode = modeFor(role);
  const bothReady = Boolean(self?.complete && manager?.complete);

  const start = () => {
    notice = null;
    if (mode === "both") return go({ employeeId: employee.id, cycle: ui.cycle, side: "both" });
    const existing = draft(employee, mode);
    if (!existing && role !== "HR") session.saveReview(employee.id, ui.cycle, mode, createDraft(employee, ui.cycle));
    const d = draft(employee, mode);
    if (d) {
      refreshTiles();
      go({ employeeId: employee.id, cycle: ui.cycle, side: mode });
    }
  };

  const loadSample = (force = false) => {
    const sides = role === "Employee" ? ["self"] : ["self", "manager"];
    const exists = sides.some((s) => draft(employee, s)) || (role !== "Employee" && draft(employee, "meeting"));
    if (exists && !force) {
      confirmation = {
        text: "This replaces the current review" + (role === "Employee" ? "" : "s") + " for " + employee.name +
          " in this review period with the sample. Replace and continue?",
        yes: "Replace with sample",
        action: () => loadSample(true),
      };
      rerender("confirm-cancel");
      return;
    }
    const sampleTemplate = selectedTemplate(employee, ui.cycle);
    for (const s of sides) session.saveReview(employee.id, ui.cycle, s, createSample(employee, ui.cycle, s, sampleTemplate));
    if (role !== "Employee") session.discardReview(employee.id, ui.cycle, "meeting");
    notice = null;
    refreshTiles();
    const side = role === "Employee" ? "self" : "both";
    go({ employeeId: employee.id, cycle: ui.cycle, side });
  };

  const statusItem = (side) => {
    const d = draft(employee, side);
    const st = reviewStatus(d, employee);
    return h("div", { class: "status-item", "data-status": side },
      h("div", {},
        h("strong", {}, SIDE_NAMES[side] + ": " + st.label),
        d && !d.complete ? h("div", { class: "hint" }, st.answered + " of " + reviewQuestions(d, employee).length + " questions answered") : null,
        d?.template ? h("div", { class: "hint template-version" }, "Template v" + d.template.version) : null,
        d?.sample ? h("div", { class: "hint" }, "Sample review") : null),
      d ? h("div", { class: "button-row" },
        btn(role === "HR" ? "View" : d.complete ? "View or edit" : "Continue", () => {
          notice = null;
          if (role !== "HR" && d.complete) {
            d.step = finishStep(d, employee);
            session.saveReview(employee.id, ui.cycle, side, d);
          }
          go({ employeeId: employee.id, cycle: ui.cycle, side });
        }, "ghost", { "aria-label": (role === "HR" ? "View " : d.complete ? "View or edit " : "Continue ") + SIDE_NAMES[side].toLowerCase() }),
      ) : null);
  };

  const current = mode === "both" ? null : draft(employee, mode);
  let startLabel = mode === "both" ? "Open side-by-side" : "Start review";
  if (role === "HR" && mode !== "both") startLabel = "View review";
  else if (current) startLabel = current.complete ? "View or edit review" : "Continue review";

  const hrUnavailable = role === "HR" && mode !== "both" && !current;

  const screen = h("div", { class: "review-screen setup-layout" });
  const main = h("section", { class: "card stack review-main" },
    h("div", {},
      h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, role === "HR" ? "View reviews" : "Start a review"),
      h("p", { class: "muted lead" }, role === "HR"
        ? "HR can view reviews and receive submitted records. Only the employee and manager write reviews."
        : "One question at a time. Your answers stay here while this page is open.")),
    notice ? h("p", { class: "callout success", role: "status" }, notice) : null,
    h("div", { class: "setup-fields" },
      h("div", { class: "stack-sm" },
        cycle.scheduled
          ? h("div", { class: "stack-sm" },
              h("span", { class: "field-label" }, "Scheduled review"),
              h("strong", {}, cycle.label),
              h("div", { class: "button-row" },
                btn("Back to schedule", () => reviewExtensions.showSchedule?.()),
                btn("Use a manual review", () => { ui.cycle = "annual"; rerender("cycle-annual"); })))
          : choice("cycle", "Review period", ["quarterly", "semiannual", "annual"].map((c) => [c, CYCLES[c].name]), ui.cycle, (v) => { ui.cycle = v; }),
        h("p", { class: "hint" }, cycle.label + " · Goals for: " + cycle.horizon)),
      h("div", { class: "stack-sm" },
        choice("mode", "Review",
          role === "Employee" ? [["self", "Self-review"]] : [["self", "Self-review"], ["manager", "Manager review"], ["both", "Side-by-side"]],
          mode, (v) => { selected = v; }))),
    h("div", { class: "employee-row" },
      role === "Employee"
        ? h("div", { class: "field" }, h("span", { class: "field-label" }, "Employee"), h("strong", { class: "fixed-employee" }, employee.name))
        : labeled("employee-select", "Employee", employeeSelect("employee-select", employee, (id) => {
            ui.employeeId = id;
            if (CYCLES[ui.cycle].scheduled && CYCLES[ui.cycle].employeeId !== id) ui.cycle = "annual";
            confirmation = null;
            notice = null;
            rerender("employee-select");
          })),
      h("dl", { class: "employee-details" },
        h("div", {}, h("dt", {}, "Department"), h("dd", {}, department.name)),
        h("div", {}, h("dt", {}, "Manager"), h("dd", {}, department.manager)))),
    h("div", { class: "status-list" }, statusItem("self"), role === "Employee" ? null : statusItem("manager")),
    mode === "both" && !bothReady
      ? h("p", { class: "callout" }, "Complete both the self-review and the manager review, or load the sample completed review.")
      : null,
    hrUnavailable
      ? h("p", { class: "callout" }, "This " + SIDE_NAMES[mode].toLowerCase() + " has not started. Load the sample completed review to view an example.")
      : null,
    h("div", { class: "button-row setup-actions" },
      btn(startLabel, () => {
        if (current?.complete && role !== "HR") {
          current.step = finishStep(current, employee);
          session.saveReview(employee.id, ui.cycle, mode, current);
        }
        start();
      }, "primary", { disabled: hrUnavailable }),
      btn("Load sample completed review", () => loadSample(false))),
    confirmation ? h("div", { class: "callout warn stack-sm", role: "alert" },
      h("p", {}, confirmation.text),
      h("div", { class: "button-row" },
        btn(confirmation.yes, () => { const action = confirmation.action; confirmation = null; action(); }, "primary"),
        btn("Cancel", () => { confirmation = null; rerender(); }, "ghost", { id: "confirm-cancel" }))) : null,
  );

  for (const id of ["cycle", "mode"]) {
    for (const b of main.querySelectorAll("#" + id + " button")) b.id = id + "-" + b.dataset.value;
  }

  const aside = h("aside", { class: "card stack review-aside", "aria-label": "What this review includes" },
    h("h2", { class: "panel-title" }, "What this review includes"),
    h("ol", { class: "outline-list" },
      h("li", {}, h("strong", {}, department.name), h("span", {}, selectedTemplate(employee).sections["department:" + department.id].length + " questions about day-to-day work")),
      h("li", {}, h("strong", {}, "Behaviors"), h("span", {}, selectedTemplate(employee).sections.behavior.length + " questions on how people work together")),
      h("li", {}, h("strong", {}, "Core values"), h("span", {}, selectedTemplate(employee).sections.core.map((q) => q.label.replace(/^Core value · /, "")).join(" · "))),
      h("li", {}, h("strong", {}, "SMART goals"), h("span", {}, "Up to 3 goals for " + cycle.horizon)),
      h("li", {}, h("strong", {}, "Feedback"), h("span", {}, selectedTemplate(employee).sections.feedback.length + " optional feedback questions"))),
    h("p", { class: "muted template-version" }, "Template v" + selectedTemplate(employee).version + " · " + estimateLabel(estimatedSeconds(selectedTemplate(employee), employee.department))),
    h("p", { class: "hint aside-note" }, role === "Employee"
      ? "Finishing your self-review keeps it ready for your manager in this demo. Nothing is sent to HR from one side alone."
      : "When both sides are complete, compare them side by side and prepare for the follow-up meeting. Nothing is sent to HR from one side alone."),
    ...discardControl(employee, role));
  screen.append(main, aside);
  const receipt = reviewExtensions.receipt();
  return receipt ? h("div", { class: "review-screen stack" }, receipt, screen) : screen;
}

function discardControl(employee, role) {
  if (role === "HR") return [];
  const sides = role === "Employee" ? ["self"] : ["self", "manager", "meeting"];
  if (!sides.some((s) => draft(employee, s))) return [];
  if (confirmation?.discard) return [];
  return [btn("Discard current draft" + (role === "Employee" ? "" : "s"), () => {
    confirmation = {
      discard: true,
      text: "Discard the current " + (role === "Employee" ? "self-review" : "reviews and meeting notes") + " for " + employee.name + " in this review period?",
      yes: "Discard",
      action: () => {
        for (const s of sides) session.discardReview(employee.id, ui.cycle, s);
        notice = null;
        rerender("screen-title");
      },
    };
    rerender("confirm-cancel");
  }, "text-button discard")];
}

function progress(review, employee) {
  const step = review.step;
  const TOTAL_STEPS = reviewQuestions(review, employee).length + 3;
  const template = reviewTemplate(review);
  const text = (step + 1) + " of " + TOTAL_STEPS + " steps";
  const fill = h("div", { class: "progress-fill" });
  fill.style.width = ((step + 1) / TOTAL_STEPS * 100) + "%";
  return h("div", { class: "review-progress" },
    h("div", { class: "progress-text" },
      h("strong", { id: "progress-count" }, text),
      h("span", { class: "muted", id: "progress-time" }, estimateLabel(estimatedSeconds(template, employee.department)))),
    h("div", {
      class: "progress-track", role: "progressbar", "aria-label": "Review progress",
      "aria-valuemin": "0", "aria-valuemax": String(TOTAL_STEPS), "aria-valuenow": String(step + 1),
      "aria-valuetext": text,
    }, fill));
}

export function goalView(goal, number, review = null) {
  return h("div", { class: "goal-readout" },
    h("h4", {}, "Goal " + number),
    h("dl", {}, reviewGoalFields(review).map((f) => {
      let value;
      if (f.key === "time") value = [formatDate(goal.date), goal.timing].filter(Boolean).join(" · ");
      else value = goal[f.key];
      return h("div", {}, h("dt", {}, f.label), h("dd", { class: "wrap-text" }, value || "Not provided"));
    })));
}

function flow(active) {
  const role = session.getRole();
  const employee = currentEmployee();
  const { side, cycle: cycleId } = active;
  const cycle = CYCLES[cycleId];
  const review = session.readReview(employee.id, cycleId, side);
  if (!review) return setup();

  const questions = reviewQuestions(review, employee);
  const GOAL_STEP = questions.length;
  const FEEDBACK_STEP = GOAL_STEP + 1;
  const FINISH_STEP = GOAL_STEP + 2;
  const TOTAL_STEPS = GOAL_STEP + 3;
  const GOAL_FIELDS = reviewGoalFields(review);
  const FEEDBACK = { self: reviewFeedback(review, "self"), manager: reviewFeedback(review, "manager") };
  const readonly = role === "HR";
  const step = readonly ? FINISH_STEP : review.step;

  const save = (changed = true) => {
    if (readonly) return;
    if (changed) {
      review.complete = false;
      delete review.sample;
    }
    session.saveReview(employee.id, cycleId, side, review);
    if (role === "Employee") refreshTiles();
  };

  const toStep = (n) => {
    if (n > review.step && n === review.step + 1 && !canAdvance(review, employee, review.step)) return;
    review.step = n;
    session.saveReview(employee.id, cycleId, side, review);
    go(active);
  };

  const leave = () => go(null);
  const header = h("div", { class: "flow-context actions" },
    contextMeta(employee, cycleId),
    btn("Back to setup", leave, "text-button"));
  const card = h("section", { class: "card stack review-flow-card" });

  const title = (text, cls = "screen-title") => h("h2", { id: "screen-title", tabindex: "-1", class: cls }, text);

  if (step < questions.length) {
    const q = questions[step];
    const answer = review.answers[q.id] || { rating: null, comment: "" };
    const helper = h("p", { class: "hint", id: "rating-help", "aria-live": "polite" },
      isAnswered(answer.rating) ? "" : "Choose a rating to continue.");
    const next = btn("Next", () => toStep(step + 1), "primary", {
      disabled: !canAdvance(review, employee, step), id: "review-next",
    });
    const options = [...RATINGS.map((r) => ({ value: r.value, label: r.label })), { value: NOT_OBSERVED, label: "Not observed" }];
    const ratingGroup = h("fieldset", { class: "rating-fieldset", "aria-labelledby": "screen-title" },
      h("legend", { class: "sr-only" }, "Rating"),
      h("div", { class: "rating-options" }, options.map((o) => {
        const numeric = typeof o.value === "number";
        const input = h("input", { "aria-label": ratingText(o.value),
          type: "radio", name: "rating", value: String(o.value),
          checked: answer.rating === o.value,
          onchange: () => {
            review.answers[q.id] = { ...(review.answers[q.id] || { comment: "" }), rating: o.value };
            save();
            next.disabled = false;
            helper.textContent = "";
            if (returnButton) returnButton.disabled = !isComplete(review, employee);
          },
        });
        return h("label", { class: "rating-option" + (numeric ? "" : " rating-none") },
          input,
          numeric ? h("span", { class: "rating-number", "aria-hidden": "true" }, String(o.value)) : null,
          numeric ? h("span", { class: "sr-only" }, o.value + " · ") : null,
          h("span", { class: "rating-label" }, o.label));
      })));
    let returnButton = null;
    if (active.returnToSummary) {
      returnButton = btn("Return to review & finish", () => {
        active.returnToSummary = false;
        toStep(FINISH_STEP);
      }, "ghost", { disabled: !isComplete(review, employee) });
    }
    const comment = area("review-comment", answer.comment, (v) => {
      review.answers[q.id] = { rating: null, ...(review.answers[q.id] || {}), comment: v };
      save();
    }, { rows: 3, maxlength: 2000, placeholder: side === "self" ? "Add an example (optional)" : "Add an example or note (optional)" });
    card.append(
      h("div", { class: "actions" },
        h("span", { class: "section-kicker" }, q.label),
        h("span", { class: "muted" }, "Question " + (step + 1) + " of " + questions.length)),
      title(questionText(q, side, employee), "question-title"),
      q.section === "core" ? h("p", { class: "muted core-description" }, coreDescription(q)) : "",
      ratingGroup,
      labeled("review-comment", "Comment (optional)", comment),
      h("div", { class: "flow-nav" },
        btn("Back", () => step === 0 ? leave() : toStep(step - 1)),
        h("div", { class: "button-row" }, returnButton,
          h("div", { class: "next-wrap" }, helper, next))),
    );
    if (step === 0) card.insertBefore(h("p", { class: "hint" }, "Rate what you saw during this review period. Comments are optional but help the follow-up meeting."), ratingGroup);
  } else if (step === GOAL_STEP) {
    card.append(
      h("div", { class: "actions" }, h("span", { class: "section-kicker" }, "Goals for " + cycle.horizon), h("span", { class: "muted" }, review.goals.length + " of 3 goals")),
      title("SMART goals"),
      h("p", { class: "muted" }, (cycleId === "quarterly" || CYCLES[cycleId].cadence === "quarterly")
        ? "Goals are optional for a quarterly review. You can add up to 3."
        : "Write up to 3 goals for the next review period. At least one goal is recommended."));
    const hasGoals = review.goals.some((g) => !goalIsEmpty(g));
    const warning = h("p", { class: "callout warn", id: "goal-warning", hidden: (cycleId === "quarterly" || CYCLES[cycleId].cadence === "quarterly") || hasGoals },
      "No goals yet. Adding at least one goal helps focus the next review period, but you can continue without one.");

    const update = () => {
      save();
      warning.hidden = (cycleId === "quarterly" || CYCLES[cycleId].cadence === "quarterly") || review.goals.some((g) => !goalIsEmpty(g));
    };

    review.goals.forEach((goal, i) => {
      const result = h("div", { class: "goal-check-result", "aria-live": "polite" });
      let checked = false;
      const changed = (key, value) => {
        goal[key] = value;
        update();
        if (checked) {
          checked = false;
            cancelAssist(result);
            result.replaceChildren(h("p", { class: "hint" }, "Goal changed. Check this goal again to update the suggestions."));
        }
      };
      const fields = GOAL_FIELDS.map((f) => {
        const id = "goal-" + i + "-" + f.key;
        if (f.key === "time") {
          const date = h("input", {
            type: "date", id, value: goal.date, min: "2027-01-04",
            "aria-describedby": id + "-hint",
            oninput: (e) => changed("date", e.target.value),
          });
          const use = btn("Use suggested date (" + formatDate(cycle.suggestedDate) + ")", () => {
            date.value = cycle.suggestedDate;
            changed("date", cycle.suggestedDate);
          }, "text-button");
          return h("div", { class: "time-fields" },
            h("div", { class: "field" },
              labeled(id, f.label, date, f.prompt), use),
            labeled("goal-" + i + "-timing", "Timing details (optional)",
              h("input", { type: "text", id: "goal-" + i + "-timing", value: goal.timing, maxlength: 300, autocomplete: "off",
                placeholder: "For example, check progress each month", oninput: (e) => changed("timing", e.target.value) })));
        }
        return labeled(id, f.label, area(id, goal[f.key], (v) => changed(f.key, v), {
          rows: 2, maxlength: 1000, ...described(id, f.prompt),
        }), f.prompt);
      });
      card.append(h("fieldset", { class: "goal-card", id: "goal-" + i },
        h("legend", { id: "goal-" + i + "-title", tabindex: "-1" }, "Goal " + (i + 1)),
        h("div", { class: "people-grid" }, fields),
        h("div", { class: "actions" },
          btn("Check this goal", () => {
            checked = true;
            const demo = h("div", { class: "goal-checks stack-sm" },
              h("div", { class: "actions" }, h("strong", {}, "Demo Mode goal check"), h("span", { class: "hint" }, "Suggestion · review before using")),
              h("ul", {}, checkGoal(goal, GOAL_FIELDS).map((c) => h("li", {},
                h("strong", {}, c.label),
                h("span", { class: c.clear ? "tag-done" : "tag-gap" }, c.status),
                c.suggestion ? h("span", {}, c.suggestion) : null))));
            const text = GOAL_FIELDS.map((f) => f.label + " (" + f.prompt + "): " +
              (f.key === "time" ? [goal.date, goal.timing].filter(Boolean).join(" · ") : goal[f.key] || "")).join("\n");
            showAssist(result, "goal", text, demo);
          }),
          btn("Remove goal", () => {
            review.goals.splice(i, 1);
            save();
            rerender("add-goal");
          }, "ghost", { "aria-label": "Remove goal " + (i + 1) })),
        result));
    });
    card.append(warning);
    if (review.goals.length < 3) {
      card.append(h("div", {}, btn("Add another goal", () => {
        review.goals.push(emptyGoal());
        save(false);
        rerender("goal-" + (review.goals.length - 1) + "-" + GOAL_FIELDS[0].key);
      }, review.goals.length ? "ghost" : "primary", { id: "add-goal" })));
    }
    card.append(navigation(step, toStep, active, review, employee));
  } else if (step === FEEDBACK_STEP) {
    card.append(
      h("span", { class: "section-kicker" }, SIDE_NAMES[side]),
      title("Feedback"),
      h("p", { class: "muted" }, "All feedback questions are optional."));
    FEEDBACK[side].forEach((label, i) => {
      const id = "feedback-" + i;
      card.append(labeled(id, label, area(id, review.feedback[i], (v) => {
        review.feedback[i] = v;
        save();
      }, { rows: 3, maxlength: 2000 })));
    });
    card.append(navigation(step, toStep, active, review, employee));
  } else {
    card.append(
      h("span", { class: "section-kicker" }, SIDE_NAMES[side] + (readonly ? " · View only" : "")),
      title(readonly ? SIDE_NAMES[side] : "Review & finish"),
      h("p", { class: "muted" }, readonly
        ? "HR can read this review. Changes are made by the employee or manager."
        : "Check your answers before finishing. Finishing this side does not send anything to HR."),
      summary(review, employee, side, readonly ? null : (n) => {
        active.returnToSummary = true;
        toStep(n);
      }));
    if (readonly) {
      card.append(h("div", { class: "actions" }, btn("Back to setup", leave)));
    } else {
      const complete = isComplete(review, employee);
      card.append(h("div", { class: "flow-nav" },
        btn("Back", () => { active.returnToSummary = false; toStep(FEEDBACK_STEP); }),
        h("div", { class: "button-row" },
          complete ? null : h("span", { class: "hint" }, "Answer every question to finish."),
          btn(side === "self" ? "Finish self-review" : "Finish manager review", () => {
            if (!isComplete(review, employee)) return;
            review.goals = review.goals.filter((g) => !goalIsEmpty(g));
            review.complete = true;
            review.step = FINISH_STEP;
            session.saveReview(employee.id, cycleId, side, review);
            const other = side === "self" ? "manager" : "self";
            const otherDone = session.readReview(employee.id, cycleId, other)?.complete;
            notice = SIDE_NAMES[side] + " finished. Nothing has been sent to HR." +
              (role !== "Employee" && otherDone ? " Both sides are ready to compare." : "");
            if (role !== "Employee") selected = otherDone ? "both" : other;
            go(null);
          }, "primary", { disabled: !complete }))));
    }
  }

  return h("div", { class: "review-screen flow-screen" },
    h("div", { class: "card flow-top" },
      h("div", { class: "flow-heading" }, h("strong", {}, SIDE_NAMES[side]),
        h("span", { class: "tag-neutral template-version" }, "Template v" + reviewTemplate(review).version), review.complete ? h("span", { class: "tag-done" }, "Complete") : null),
      header,
      readonly ? null : progress(review, employee)),
    card);
}

function navigation(step, toStep, active, review, employee) {
  const FEEDBACK_STEP = reviewQuestions(review, employee).length + 1;
  const FINISH_STEP = FEEDBACK_STEP + 1;
  return h("div", { class: "flow-nav" },
    btn("Back", () => toStep(step - 1)),
    h("div", { class: "button-row" },
      active.returnToSummary && step < FEEDBACK_STEP
        ? btn("Return to review & finish", () => { active.returnToSummary = false; toStep(FINISH_STEP); }, "ghost", { disabled: !isComplete(review, employee) })
        : null,
      btn("Next", () => toStep(step + 1), "primary", { id: "review-next" })));
}

export function summary(review, employee, side, edit) {
  const GOAL_STEP = reviewQuestions(review, employee).length;
  const FEEDBACK_STEP = GOAL_STEP + 1;
  const FEEDBACK = { self: reviewFeedback(review, "self"), manager: reviewFeedback(review, "manager") };
  const editButton = (n, label) => edit
    ? btn("Edit", () => edit(n), "text-button", { "aria-label": "Edit " + label })
    : null;
  const questions = reviewQuestions(review, employee);
  const goals = review.goals.filter((g) => !goalIsEmpty(g));
  let last = "";
  const list = h("div", { class: "summary-list" });
  questions.forEach((q, i) => {
    if (q.section !== last) {
      last = q.section;
      list.append(h("h3", { class: "summary-section" }, q.section === "core" ? "Core values" : q.label));
    }
    const a = review.answers[q.id] || {};
    list.append(h("div", { class: "summary-row" },
      h("div", { class: "summary-content" },
        h("p", {}, (i + 1) + ". " + questionText(q, side, employee)),
        a.comment ? h("p", { class: "answer-comment wrap-text" }, a.comment) : null),
      h("strong", { class: "summary-rating" }, ratingText(a.rating)),
      editButton(i, "question " + (i + 1))));
  });
  list.append(
    h("div", { class: "summary-head" }, h("h3", { class: "summary-section" }, "SMART goals"), editButton(GOAL_STEP, "SMART goals")),
    goals.length ? h("div", { class: "people-grid" }, goals.map((g, i) => goalView(g, i + 1, review))) : h("p", { class: "muted" }, "No goals added."),
    h("div", { class: "summary-head" }, h("h3", { class: "summary-section" }, "Feedback"), editButton(FEEDBACK_STEP, "feedback")),
    h("div", { class: "stack-sm" }, FEEDBACK[side].map((label, i) => h("div", { class: "summary-feedback" },
      h("strong", {}, label),
      h("p", { class: review.feedback[i] ? "wrap-text" : "muted" }, review.feedback[i] || "No answer provided.")))));
  return list;
}

function unavailableComparison(employee) {
  const self = draft(employee, "self");
  const manager = draft(employee, "manager");
  const ready = self?.complete && manager?.complete;
  return h("section", { class: "card stack review-screen" },
    h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Side-by-side review"),
    contextMeta(employee, ui.cycle),
    ready
      ? h("div", { class: "stack" },
          h("p", {}, "Both reviews are complete. " + compareReviews(employee, self, manager).gapSummary),
          h("div", { class: "status-list" }, ["self", "manager"].map((side) => h("div", { class: "status-item" },
            h("strong", {}, SIDE_NAMES[side] + ": complete"),
            btn("View " + SIDE_NAMES[side].toLowerCase(), () => go({ employeeId: employee.id, cycle: ui.cycle, side }))))))
      : h("p", { class: "callout" }, "Complete both the self-review and the manager review, or load the sample completed review."),
    h("div", {}, btn("Back to setup", () => go(null))));
}

export function renderReviews() {
  const role = session.getRole();
  const active = activeByRole[role];
  if (!active) return setup();
  const employee = currentEmployee();
  if (!allowed(role, active.side) || active.employeeId !== employee.id || active.cycle !== ui.cycle) {
    delete activeByRole[role];
    return setup();
  }
  if (active.side === "both") {
    const self = draft(employee, "self");
    const manager = draft(employee, "manager");
    if (self?.complete && manager?.complete && reviewExtensions.comparison) {
      return reviewExtensions.comparison(employee, ui.cycle, self, manager);
    }
    return unavailableComparison(employee);
  }
  return flow(active);
}

screens.reviews = renderReviews;
screens.reviewEstimate = () => {
  const employee = currentEmployee();
  const template = selectedTemplate(employee, ui.cycle);
  return {
    count: templateQuestions(template, employee.department).length,
    estimate: estimateLabel(estimatedSeconds(template, employee.department)),
  };
};
