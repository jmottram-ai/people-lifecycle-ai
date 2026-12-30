import { session, ui } from "./app.js";
import { CYCLES } from "./data.js";
import { templates, resolveTemplate } from "./templates.js";
import { applyTemplate, newReview, sampleReview } from "./review-model.js";

// Both sides of one review use the version that was current when the review opened.
export function selectedTemplate(employee, cycle = ui.cycle) {
  const config = CYCLES[cycle];
  if (config?.template) return templates.get(config.template.id, config.template.version);
  for (const side of ["self", "manager"]) {
    const existing = session.readReview(employee.id, cycle, side);
    if (existing?.template) return resolveTemplate(existing);
  }
  return templates.get(["quarterly", "semiannual", "annual"].includes(cycle) ? cycle : "annual");
}

export function createDraft(employee, cycle = ui.cycle) {
  return applyTemplate(newReview(), selectedTemplate(employee, cycle));
}

export function createSample(employee, cycle, side, template = selectedTemplate(employee, cycle)) {
  return sampleReview(employee, cycle, side, template);
}
