import { templates, resolveTemplate, templateQuestions, defaultTemplate } from "./templates.js";
import { CYCLES, CORE_VALUES } from "./data.js";
import { questionsFor, ratingText, RATINGS, NOT_OBSERVED, FEEDBACK } from "./questions.js";

export const TOTAL_STEPS = 16;
export const GOAL_STEP = 13;
export const FEEDBACK_STEP = 14;
export const FINISH_STEP = 15;
export const SIDE_NAMES = { self: "Self-review", manager: "Manager review" };

export function emptyGoal() {
  return { specific: "", measurable: "", achievable: "", relevant: "", date: "", timing: "" };
}

export function newReview() {
  return { answers: {}, goals: [], feedback: ["", "", ""], step: 0, complete: false };
}

export function isAnswered(value) {
  return value === NOT_OBSERVED || RATINGS.some((r) => r.value === value);
}

export function goalIsEmpty(goal) {
  return !goal || [goal.specific, goal.measurable, goal.achievable, goal.relevant, goal.date, goal.timing,
    ...Object.keys(goal).filter((k) => k.startsWith("custom-")).map((k) => goal[k])]
    .every((v) => !String(v || "").trim());
}

export function isComplete(review, employee) {
  if (!review) return false;
  return reviewQuestions(review, employee).every((q) => isAnswered(review.answers?.[q.id]?.rating));
}

export function canAdvance(review, employee, step) {
  const questions = reviewQuestions(review, employee);
  if (step < 0 || step >= questions.length + 2) return false;
  if (step < questions.length) return isAnswered(review.answers?.[questions[step].id]?.rating);
  return true;
}

export function reviewStatus(review, employee) {
  const questions = reviewQuestions(review, employee);
  const answered = questions.filter((q) => isAnswered(review?.answers?.[q.id]?.rating)).length;
  return {
    answered,
    label: !review ? "not started" : review.complete ? "complete" : "in progress",
  };
}

export function timeLeft(review, employee) {
  let seconds = 0;
  for (const q of questionsFor(employee.department)) {
    if (!isAnswered(review?.answers?.[q.id]?.rating)) seconds += 45;
  }
  if (!review || review.step <= GOAL_STEP) {
    if (!review?.goals?.some((g) => !goalIsEmpty(g))) seconds += 180;
  }
  if (!review || review.step <= FEEDBACK_STEP) {
    if (!(review?.feedback || []).some((f) => f.trim())) seconds += 120;
  }
  if (review?.complete) return 0;
  return Math.ceil(seconds / 60);
}

export const GOAL_FIELDS = [
  { key: "specific", label: "Specific", prompt: "What exactly will be done?" },
  { key: "measurable", label: "Measurable", prompt: "How will we know it is done?" },
  { key: "achievable", label: "Achievable", prompt: "What makes this realistic, and what support is needed?" },
  { key: "relevant", label: "Relevant", prompt: "Why does this matter to the team or company?" },
  { key: "time", label: "Time-bound", prompt: "By when?" },
];

const wordCount = (value) => String(value || "").trim().split(/\s+/).filter(Boolean).length;

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function checkStandardGoal(goal) {
  const suggestions = {
    specific: "Describe the specific action or deliverable in one sentence.",
    measurable: "Add a number or measure so progress can be checked.",
    achievable: "Say what makes this realistic and who or what will help.",
    relevant: "Explain how this helps the team or the company.",
    time: "Add a completion date so everyone knows when to review progress.",
  };
  return GOAL_FIELDS.map((f) => {
    let clear;
    if (f.key === "time") {
      clear = validDate(goal.date);
    } else {
      const text = String(goal[f.key] || "").trim();
      clear = wordCount(text) >= 3;
      if (f.key === "measurable" && clear) {
        clear = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|once|twice|daily|weekly|monthly|quarterly|every|each|all|percent|zero|none|checklist|approved|completed|published|certified|delivered)\b/i.test(text);
      }
    }
    return {
      key: f.key,
      label: f.label,
      clear,
      status: clear ? "Clear" : "Needs detail",
      suggestion: clear ? "" : suggestions[f.key],
    };
  });
}

const SAMPLE_SELF = [5, 4, 4, 5, 4, 4, 5, 5, 3, 4, 4, 5, NOT_OBSERVED];
const SAMPLE_MANAGER = [4, 4, 2, 4, 4, 4, 3, 5, 3, 4, 5, 5, 4];

export function sampleReview(employee, cycle, side, template = null) {
  const seed = employee.name.length + cycle.length;
  const review = newReview();
  if (template) applyTemplate(review, template);
  const questions = reviewQuestions(review, employee);
  const defaults = questionsFor(employee.department);
  questions.forEach((q, index) => {
    const originalIndex = defaults.findIndex((d) => d.id === q.id);
    const i = !template ? index : originalIndex >= 0 ? originalIndex : -1;
    const values = [...(side === "self" ? SAMPLE_SELF : SAMPLE_MANAGER)];
    if (i < 0) {
      review.answers[q.id] = { rating: 4, comment: "" };
      return;
    }
    // Keep the highlighted differences for every employee; vary one middle answer slightly.
    if (i === 4 && (seed % 2 === 0)) values[i] = 5;
    const rating = values[i];
    let comment = "";
    if (i === 0) comment = side === "self"
      ? "I organized the weekly work plan and agreed priorities with the team on Mondays."
      : employee.firstName + " keeps the week organized and raises changes in priorities early.";
    if (i === 2) comment = side === "self"
      ? "I checked in with colleagues before passing work along during the last month."
      : "Some handoffs needed a follow-up to clarify the next step. Let's agree on a short checklist.";
    if (i === 6 || i === 11) comment = side === "self"
      ? "I sent a weekly written update so colleagues could follow open decisions."
      : "A little earlier notice on changes would help the rest of the team plan.";
    if (i === 12) comment = side === "self"
      ? "I joined several team meetings but would like to discuss examples of working across teams."
      : "Helped a colleague prepare for a team presentation.";
    if (side === "manager" && i === 11) comment = "Explains decisions plainly and shares the reasons behind them.";
    review.answers[q.id] = { rating, comment };
  });
  const date = CYCLES[cycle].suggestedDate;
  review.goals = side === "self"
    ? [{
        specific: "Create and use a shared handoff checklist for recurring work.",
        measurable: "Use the checklist for all recurring handoffs and review three examples each month.",
        achievable: "I can draft it from current notes during a weekly planning hour, with my manager reviewing it.",
        relevant: "Clear handoffs reduce follow-up questions and help the whole team meet deadlines.",
        date, timing: "Review monthly with my manager.",
      }]
    : [{
        specific: "Lead a monthly session to share practical improvements with the team.",
        measurable: "Hold one session each month and record the actions the team agrees.",
        achievable: "Keep each session to thirty minutes and use the existing team meeting.",
        relevant: "Sharing improvements helps colleagues avoid repeating the same problems.",
        date, timing: "",
      }];
  review.feedback = side === "self"
    ? [
        "I made the weekly planning routine easier for the team to follow.",
        "I would like to give earlier updates when plans change.",
        "A short monthly check-in and feedback on my written updates.",
      ]
    : [
        employee.firstName + " is dependable, organized and generous with help.",
        "Agree on handoff details before passing work to another person.",
        "Monthly check-ins and time to write and test a shared handoff checklist.",
      ];
  if (template) {
    review.feedback = template.sections.feedback.map((_, i) => review.feedback[i] || "");
  }
  review.step = questions.length + 2;
  review.complete = true;
  review.sample = true;
  return review;
}

export function difference(self, manager) {
  if (typeof self !== "number" || typeof manager !== "number") {
    return { value: null, gap: false, label: "–", text: "–" };
  }
  const value = Math.abs(self - manager);
  return {
    value,
    gap: value >= 2,
    label: value === 0 ? "Same" : value + (value === 1 ? " point" : " points"),
    text: value >= 2 ? "Gap of " + value : value === 0 ? "Same" : value + (value === 1 ? " point" : " points"),
  };
}

export const SECTIONS = [
  { id: "department", name: "Department" },
  { id: "behavior", name: "Behaviors" },
  { id: "core", name: "Core values" },
];

export function plainAverage(values) {
  const nums = values.filter((v) => typeof v === "number");
  return nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1) : "–";
}

export function compareReviews(employee, self, manager) {
  // Both sides normally share a version. Include both sets if legacy drafts differ.
  const questions = [...reviewQuestions(self.template ? self : manager, employee)];
  for (const q of reviewQuestions(manager, employee)) {
    if (!questions.some((existing) => existing.id === q.id)) questions.push(q);
  }
  const order = { department: 0, behavior: 1, core: 2 };
  questions.sort((a, b) => order[a.section] - order[b.section]);
  const rows = questions.map((q) => {
    const a = self.answers[q.id] || {};
    const b = manager.answers[q.id] || {};
    const diff = difference(a.rating, b.rating);
    return { question: q, self: a, manager: b, diff };
  });
  const gaps = rows.filter((r) => r.diff.gap);
  const averages = SECTIONS.map((s) => {
    const section = rows.filter((r) => r.question.section === s.id);
    return {
      ...s,
      self: plainAverage(section.map((r) => r.self.rating)),
      manager: plainAverage(section.map((r) => r.manager.rating)),
    };
  });
  const gapSummary = gaps.length === 0
    ? "No questions differ by 2 or more points."
    : gaps.length === 1
      ? "1 question differs by 2 or more points."
      : gaps.length + " questions differ by 2 or more points.";
  return { rows, gaps, averages, gapSummary };
}

export function discussionPrompts(comparison) {
  const prompts = [];
  for (const row of comparison.gaps.slice(0, 3)) {
    prompts.push("What examples come to mind for each of you on this statement: \"" + row.question.manager + "\"");
  }
  if (prompts.length < 2) prompts.push("Where do you both see progress that should continue?");
  if (prompts.length < 3) prompts.push("Which goals and support would be most useful in the next review period?");
  return prompts;
}

export function coreDescription(question) {
  return CORE_VALUES.find((v) => question.label === "Core value · " + v.name)?.description || "";
}

export function feedbackList(review, side) {
  return reviewFeedback(review, side).map((label, i) => ({ label, text: review.feedback?.[i] || "" }));
}

export function checkGoal(goal, fields = GOAL_FIELDS) {
  const standard = checkStandardGoal(goal);
  return fields.map((f) => {
    const found = standard.find((c) => c.key === f.key);
    if (found) return { ...found, label: f.label };
    const clear = wordCount(goal[f.key]) >= 3;
    return {
      key: f.key, label: f.label, clear,
      status: clear ? "Clear" : "Needs detail",
      suggestion: clear ? "" : "Add more detail to this part of the goal.",
    };
  });
}

export { ratingText };

export function reviewQuestions(review, employee) {
  const template = resolveTemplate(review);
  return template ? templateQuestions(template, employee.department) : questionsFor(employee.department);
}

export function reviewGoalFields(review) {
  const template = resolveTemplate(review);
  return template ? template.sections.goals.map((f) => ({ key: f.id, label: f.label, prompt: f.prompt })) : GOAL_FIELDS;
}

export function reviewFeedback(review, side) {
  const template = resolveTemplate(review);
  return template ? template.sections.feedback.map((f) => f[side]) : FEEDBACK[side];
}

export function reviewTemplate(review) {
  return resolveTemplate(review) || defaultTemplate("annual");
}

export function applyTemplate(review, template) {
  review.template = { id: template.id, version: template.version };
  review.feedback = template.sections.feedback.map((_, i) => review.feedback?.[i] || "");
  return review;
}

export function finishStep(review, employee) {
  return reviewQuestions(review, employee).length + 2;
}
