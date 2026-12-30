import { CYCLES } from "./data.js";
import { session } from "./app.js";
import { h, area } from "./dom.js";
import { ratingText } from "./questions.js";
import { compareReviews, discussionPrompts, feedbackList, goalIsEmpty, reviewTemplate, finishStep } from "./review-model.js";
import { reviewExtensions, btn, contextMeta, go, goalView } from "./reviews.js";
import { reviewDetails, reviewDocument } from "./review-document.js";
import { buildPdf } from "./pdf.js";
import { confirmSubmission, renderReceipt } from "./records.js";

let onlyGaps = false;

function answer(a) {
  return [
    h("strong", { class: "compare-rating" }, ratingText(a.rating)),
    a.comment ? h("p", { class: "answer-comment wrap-text" }, a.comment) : null,
  ];
}

function editSide(employee, cycle, side) {
  const d = session.readReview(employee.id, cycle, side);
  d.step = finishStep(d, employee);
  session.saveReview(employee.id, cycle, side, d);
  go({ employeeId: employee.id, cycle, side });
}

function comparison(employee, cycle, self, manager) {
  const role = session.getRole();
  const readonly = role !== "Manager";
  const c = compareReviews(employee, self, manager);
  const meetingNotes = session.readReview(employee.id, cycle, "meeting") || "";

  const tableBody = h("tbody", { role: "rowgroup" });
  function fillRows() {
    tableBody.replaceChildren();
    for (const section of c.averages) {
      const rows = c.rows.filter((r) => r.question.section === section.id && (!onlyGaps || r.diff.gap));
      if (!rows.length) continue;
      tableBody.append(h("tr", { class: "compare-section", role: "row" },
        h("th", { colspan: "4", scope: "rowgroup", role: "rowheader" },
          section.id === "department" ? rows[0].question.label : section.name)));
      for (const r of rows) {
        const number = c.rows.indexOf(r) + 1;
        tableBody.append(h("tr", { role: "row", class: r.diff.gap ? "gap-row" : "" },
          h("td", { role: "cell" }, h("span", { class: "compare-question" }, number + ". " + r.question.manager)),
          h("td", { role: "cell", "data-label": "Self-review" }, h("div", {}, answer(r.self))),
          h("td", { role: "cell", "data-label": "Manager review" }, h("div", {}, answer(r.manager))),
          h("td", { role: "cell", "data-label": "Difference" },
            r.diff.gap ? h("span", { class: "tag-gap" }, r.diff.text) : h("span", { class: "muted" }, r.diff.text))));
      }
    }
  }
  fillRows();

  const filter = c.gaps.length ? h("label", { class: "check-filter" },
    h("input", { type: "checkbox", checked: onlyGaps, onchange: (e) => { onlyGaps = e.target.checked; fillRows(); } }),
    "Show only gaps of 2 or more points") : null;

  const error = h("p", { class: "callout error", role: "alert", hidden: true });

  function submit(sendToEmployee) {
    if (session.getRole() !== "Manager") return;
    try {
      const currentSelf = session.readReview(employee.id, cycle, "self");
      const currentManager = session.readReview(employee.id, cycle, "manager");
      const notes = session.readReview(employee.id, cycle, "meeting") || "";
      if (!currentSelf?.complete || !currentManager?.complete) {
        throw new Error("Complete both the self-review and the manager review before submitting.");
      }
      if (CYCLES[cycle].scheduledDone?.()) throw new Error("This scheduled review has already been submitted.");
      const details = reviewDetails(employee, cycle);
      details.document = reviewDocument(details, employee, currentSelf, currentManager, notes);
      const result = session.submitReview(employee.id, cycle, details, { sendToEmployee, buildPdf });
      onlyGaps = false;
      confirmSubmission(result);
      go(null);
      const receipt = document.getElementById("receipt-title");
      receipt?.focus({ preventScroll: true });
      receipt?.scrollIntoView({ block: "center" });
    } catch (e) {
      error.hidden = false;
      error.textContent = e.message || "The review could not be submitted.";
    }
  }

  const selfFeedback = feedbackList(self, "self");
  const managerFeedback = feedbackList(manager, "manager");

  function goals(review, label) {
    const list = review.goals.filter((g) => !goalIsEmpty(g));
    return h("div", { class: "stack-sm" },
      h("h3", { class: "panel-title" }, label),
      list.length ? list.map((g, i) => goalView(g, i + 1, review)) : h("p", { class: "muted" }, "No goals added."));
  }

  const notes = readonly
    ? h("div", { class: "stack-sm" },
        h("h2", { class: "panel-title" }, "Notes from the follow-up meeting"),
        h("p", { class: "wrap-text" }, meetingNotes || "No meeting notes added."))
    : h("div", { class: "field" },
        h("label", { class: "panel-title", for: "meeting-notes" }, "Notes from the follow-up meeting"),
        h("span", { class: "field-hint", id: "meeting-notes-hint" }, "Optional. Included in the PDF."),
        area("meeting-notes", meetingNotes, (value) => {
          session.saveReview(employee.id, cycle, "meeting", value);
        }, { rows: 4, maxlength: 4000, "aria-describedby": "meeting-notes-hint" }));

  return h("div", { class: "review-screen stack comparison" },
    h("section", { class: "card stack" },
      h("div", { class: "actions" },
        h("div", {},
          h("span", { class: "section-kicker" }, "Follow-up meeting"),
          h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "Side-by-side review")),
        btn("Back to setup", () => { onlyGaps = false; go(null); })),
      contextMeta(employee, cycle),
      h("p", { class: "muted template-version" }, "Template v" + reviewTemplate(self).version +
        (reviewTemplate(manager).id !== reviewTemplate(self).id || reviewTemplate(manager).version !== reviewTemplate(self).version
          ? " (self-review) · Template v" + reviewTemplate(manager).version + " (manager review)" : "")),
      h("div", { class: "average-grid" }, c.averages.map((a) =>
        h("div", { class: "average-card" },
          h("h3", {}, a.name),
          h("dl", {},
            h("div", {}, h("dt", {}, "Self-review"), h("dd", {}, a.self)),
            h("div", {}, h("dt", {}, "Manager review"), h("dd", {}, a.manager)))))),
      h("p", { class: "hint" }, "Section averages are plain averages of the ratings. Not observed is excluded from averages and differences.")),

    h("section", { class: "card stack" },
      h("div", { class: "actions" },
        h("div", {},
          h("h2", { class: "panel-title" }, "Ratings and comments"),
          h("p", { class: "gap-summary", id: "gap-summary" }, c.gapSummary)),
        h("div", { class: "button-row" },
          filter,
          readonly ? null : [
            btn("Edit self-review", () => editSide(employee, cycle, "self")),
            btn("Edit manager review", () => editSide(employee, cycle, "manager")),
          ])),
      h("table", { class: "people-table compare-table", role: "table" },
        h("caption", { class: "sr-only" }, "Self-review and manager review for " + employee.name),
        h("colgroup", {},
          h("col", { class: "col-question" }), h("col", { class: "col-answer" }),
          h("col", { class: "col-answer" }), h("col", { class: "col-diff" })),
        h("thead", { role: "rowgroup" }, h("tr", { role: "row" },
          ["Question", "Self-review", "Manager review", "Difference"].map((name) =>
            h("th", { role: "columnheader", scope: "col" }, name)))),
        tableBody)),

    h("section", { class: "card stack" },
      h("h2", { class: "panel-title" }, "SMART goals"),
      h("div", { class: "people-grid" }, goals(self, "Self-review goals"), goals(manager, "Manager review goals"))),

    h("section", { class: "card stack" },
      h("h2", { class: "panel-title" }, "Feedback"),
      selfFeedback.map((f, i) => h("div", { class: "people-grid feedback-pair" },
        [f, managerFeedback[i]].map((item, j) => h("div", { class: "summary-content" },
          h("div", { class: "hint" }, j === 0 ? "Self-review" : "Manager review"),
          h("strong", {}, item.label),
          h("p", { class: item.text ? "wrap-text" : "muted" }, item.text || "No answer provided.")))))),

    h("section", { class: "card stack" },
      h("div", { class: "actions" },
        h("h2", { class: "panel-title" }, "Discussion prompts for the meeting"),
        h("span", { class: "hint" }, "Demo Mode · Suggestion · review before using")),
      h("ol", { class: "discussion-list" }, discussionPrompts(c).map((p) => h("li", {}, p))),
      notes),

    h("section", { class: "card stack submit-card" },
      h("h2", { class: "panel-title" }, "Send the completed review"),
      h("p", { class: "muted" }, readonly
        ? "HR can view this review and receive submitted records in the inbox. Only the Manager view can submit a review."
        : "A PDF will be created in this browser and delivered to the HR records inbox (stand-in). The review form then clears. Nothing is sent to a server."),
      error,
      readonly ? null : h("div", { class: "button-row submit-actions" },
        btn("Submit to HR", () => submit(false), "primary"),
        btn("Submit to HR and send to employee", () => submit(true)))));
}

reviewExtensions.comparison = comparison;
reviewExtensions.receipt = () => renderReceipt("review");
