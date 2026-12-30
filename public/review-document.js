import { COMPANY, CYCLES, departmentById, formatDate } from "./data.js";
import { ratingText } from "./questions.js";
import {
  compareReviews, discussionPrompts, feedbackList, goalIsEmpty, reviewGoalFields, reviewTemplate, SIDE_NAMES,
} from "./review-model.js";

const bold = (text) => ({ text, bold: true });
const normal = (text) => ({ text });

export function goalTiming(goal) {
  return [formatDate(goal.date), goal.timing].filter(Boolean).join(" · ");
}

export function goalParts(goal) {
  const goals = goal.goals.filter((g) => !goalIsEmpty(g));
  if (!goals.length) return [normal("No goals added.")];
  const out = [];
  goals.forEach((g, i) => {
    if (i > 0) out.push(normal(""));
    out.push(bold("Goal " + (i + 1)));
    for (const f of reviewGoalFields(goal)) {
      const value = f.key === "time" ? goalTiming(g) : g[f.key];
      out.push(normal(f.label + ": " + (value || "Not provided")));
    }
  });
  return out;
}

export function reviewDetails(employee, cycle) {
  const d = departmentById(employee.department);
  return {
    employee: employee.name,
    employeeId: employee.id,
    department: d.name,
    manager: d.manager,
    period: CYCLES[cycle].label,
    cycle,
  };
}

export function reviewDocument({ employee, department, manager, period }, source, self, managerReview, meetingNotes) {
  const c = compareReviews(source, self, managerReview);
  const answer = (a) => [
    bold(ratingText(a.rating)),
    ...(a.comment ? [normal(a.comment)] : []),
  ];
  const blocks = [
    {
      type: "table",
      columns: [
        { label: "Employee", weight: 1 }, { label: "Department", weight: 1 },
        { label: "Manager", weight: 1 }, { label: "Review period", weight: 1.2 },
      ],
      rows: [{ cells: [employee, department, manager, period] }],
    },
    { type: "text", text: "Template v" + reviewTemplate(self).version +
      (reviewTemplate(managerReview).version !== reviewTemplate(self).version || reviewTemplate(managerReview).id !== reviewTemplate(self).id
        ? " (self-review) · Template v" + reviewTemplate(managerReview).version + " (manager review)" : "") },
    { type: "heading", text: "Section averages" },
    {
      type: "table",
      columns: [{ label: "Section", weight: 2 }, { label: "Self-review", weight: 1 }, { label: "Manager review", weight: 1 }],
      rows: c.averages.map((a) => ({ cells: [a.name, a.self, a.manager] })),
    },
    { type: "text", text: c.gapSummary + " Ratings marked Not observed are excluded from averages and differences." },
    { type: "heading", text: "Ratings and comments" },
  ];

  const columns = [
    { label: "Question", weight: 1.5 }, { label: "Self-review", weight: 1.25 },
    { label: "Manager review", weight: 1.25 }, { label: "Difference", weight: 0.72 },
  ];
  for (const section of c.averages) {
    blocks.push({
      type: "table",
      columns: [{ ...columns[0], label: section.id === "department" ? "Department · " + department : section.name }, ...columns.slice(1)],
      rows: c.rows.filter((r) => r.question.section === section.id).map((r) => ({
        highlight: r.diff.gap,
        cells: [
          [normal(r.question.manager)],
          answer(r.self),
          answer(r.manager),
          [r.diff.gap ? { text: r.diff.text, bold: true, color: "0.48 0.28 0.00" } : normal(r.diff.text)],
        ],
      })),
    });
  }

  const pair = [{ label: SIDE_NAMES.self, weight: 1 }, { label: SIDE_NAMES.manager, weight: 1 }];
  blocks.push(
    { type: "heading", text: "SMART goals" },
    { type: "table", columns: pair, rows: [{ cells: [goalParts(self), goalParts(managerReview)] }] },
    { type: "heading", text: "Feedback" },
  );
  const a = feedbackList(self, "self");
  const b = feedbackList(managerReview, "manager");
  blocks.push({
    type: "table", columns: pair,
    rows: a.map((item, i) => ({
      cells: [
        [bold(item.label), normal(item.text || "No answer provided.")],
        [bold(b[i].label), normal(b[i].text || "No answer provided.")],
      ],
    })),
  });
  blocks.push(
    { type: "heading", text: "Notes from the follow-up meeting" },
    { type: "text", text: meetingNotes || "No meeting notes added." },
  );
  return { title: COMPANY + " · Review", blocks };
}

export function reviewPrompts(employee, self, manager) {
  return discussionPrompts(compareReviews(employee, self, manager));
}
