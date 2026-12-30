import { h } from "./dom.js";
import { ratingText } from "./questions.js";
import { discussionPrompts } from "./review-model.js";
import { showAssist } from "./live-ai.js";

export function discussionPanel(c, notes) {
  const gaps = c.gaps.map((row) =>
    row.question.manager + " — Self-review: " + ratingText(row.self.rating) +
    "; Manager review: " + ratingText(row.manager.rating) + ".");
  const summary = gaps.length ? gaps.join("\n") : "No questions differ by 2 or more points.";
  const demoText = () => h("div", { class: "stack-sm" },
    h("span", { class: "hint" }, "Demo Mode · Suggestion · review before using"),
    h("p", { class: "wrap-text" }, summary),
    h("ol", { class: "discussion-list" }, discussionPrompts(c).map((p) => h("li", {}, p))));
  const result = h("div", { id: "comparison-assist", "aria-live": "polite" },
    h("ol", { class: "discussion-list" }, discussionPrompts(c).map((p) => h("li", {}, p))));
  return h("section", { class: "card stack" },
    h("div", { class: "actions" },
      h("h2", { class: "panel-title" }, "Discussion prompts for the meeting"),
      h("span", { class: "hint" }, "Suggestion · review before using")),
    result,
    h("div", {}, h("button", {
      type: "button", class: "ghost", id: "comparison-summarize",
      onclick: () => showAssist(result, "comparison", summary, demoText()),
    }, "Summarize where the reviews differ")),
    notes);
}
