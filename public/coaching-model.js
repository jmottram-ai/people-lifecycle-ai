import { COMPANY, DEMO_TODAY_ISO, departmentById, employeeById, formatDate } from "./data.js";
import { addDays } from "./schedule.js";
import { validDate } from "./review-model.js";

export const COACHING_NOTES_MAX = 2000;

export function newCoaching(employeeId) {
  const e = employeeById(employeeId);
  return {
    type: "", employeeId: e?.id || "", date: DEMO_TODAY_ISO,
    heldBy: e ? departmentById(e.department).manager : "",
    notes: "", nextStep: "", followUpChoice: "none", customDate: "", followUp: "",
  };
}

export function followUpDate(d) {
  if (!d.followUpChoice || d.followUpChoice === "none") return "";
  if (d.followUpChoice === "custom") return d.customDate || "";
  if (["7", "14", "30"].includes(d.followUpChoice) && validDate(d.date)) return addDays(d.date, Number(d.followUpChoice));
  return "";
}

export function validateCoaching(d) {
  const errors = {};
  if (!["Compliment", "Concern"].includes(d.type)) errors.type = "Choose Compliment or Concern.";
  if (!employeeById(d.employeeId)) errors.employee = "Choose an employee.";
  if (!validDate(d.date)) errors.date = "Enter the date of the conversation.";
  if (!String(d.notes || "").trim()) errors.notes = "Enter the conversation notes.";
  else if (d.notes.length > COACHING_NOTES_MAX) errors.notes = "Conversation notes must be 2,000 characters or fewer.";
  if (!["none", "7", "14", "30", "custom"].includes(d.followUpChoice)) errors.followUp = "Choose a valid follow-up.";
  if (d.followUpChoice === "custom") {
    if (!validDate(d.customDate)) errors.followUp = "Enter a follow-up date.";
    else if (validDate(d.date) && d.customDate <= d.date) errors.followUp = "The follow-up date must be after the conversation date.";
  }
  return errors;
}

export function coachingDocument(d, sendToEmployee) {
  const e = employeeById(d.employeeId);
  const department = departmentById(e.department).name;
  const followUp = followUpDate(d);
  const text = (label, value) => ({ type: "text", label, text: value || "Not provided" });
  return {
    title: COMPANY + " · Coaching record",
    blocks: [
      {
        type: "table",
        columns: [
          { label: "Type", weight: 1 }, { label: "Employee", weight: 1 },
          { label: "Department", weight: 1 }, { label: "Date", weight: 1 },
        ],
        rows: [{ cells: [d.type, e.name, department, formatDate(d.date)] }],
      },
      text("Held by", d.heldBy.trim()),
      text("Conversation notes", d.notes.trim()),
      text("Agreed next step", d.nextStep.trim()),
      { type: "text", label: "Follow-up", text: followUp ? formatDate(followUp) : "None" },
      { type: "text", label: "Copy sent to employee", text: sendToEmployee ? "yes (simulated)" : "no" },
    ],
  };
}

const TONE_RULES = [
  { pattern: /\balways\b/i, phrase: "always", suggestion: "Describe the specific occasion and when it happened." },
  { pattern: /\bnever\b/i, phrase: "never", suggestion: "Name the task and describe what happened in the examples you observed." },
  { pattern: /\blazy\b/i, phrase: "lazy", suggestion: "Describe which agreed tasks were or were not completed, and ask what support would help." },
  { pattern: /\bbad\s+attitude\b/i, phrase: "bad attitude", suggestion: "Describe the words or actions you observed and their effect on the work." },
  { pattern: /\b(careless|irresponsible|stubborn|unprofessional)\b/i, phrase: null, suggestion: "Replace the label with a specific, observable example." },
  { pattern: /\byour\s+fault\b/i, phrase: "your fault", suggestion: "Describe the outcome and discuss what would help prevent it next time." },
];

export function checkTone(notes) {
  const findings = [];
  for (const rule of TONE_RULES) {
    const match = String(notes || "").match(rule.pattern);
    if (match) findings.push({ phrase: match[0], suggestion: rule.suggestion });
  }
  return findings;
}
