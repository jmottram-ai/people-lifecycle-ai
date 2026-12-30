import { DEPARTMENTS, departmentById } from "./data.js";
import { DEPARTMENT_QUESTIONS, BEHAVIOR_QUESTIONS, CORE_QUESTIONS, FEEDBACK } from "./questions.js";
import { DEFAULT_SURVEY_QUESTIONS, PREVIOUS_SURVEY_ACTIONS } from "./survey-defaults.js";

export const TEMPLATE_LIMITS = Object.freeze({ text: 300, label: 60, questionsPerSection: 30 });
export const TEMPLATE_NAMES = {
  intro: "90-day intro",
  quarterly: "Quarterly",
  semiannual: "Semi-annual",
  annual: "Annual",
  survey: "Engagement survey",
};

export const DEFAULT_GOAL_FIELDS = [
  { id: "specific", label: "Specific", prompt: "What exactly will be done?" },
  { id: "measurable", label: "Measurable", prompt: "How will we know it is done?" },
  { id: "achievable", label: "Achievable", prompt: "What makes this realistic, and what support is needed?" },
  { id: "relevant", label: "Relevant", prompt: "Why does this matter to the team or company?" },
  { id: "time", label: "Time-bound", prompt: "By when?" },
];

export function defaultTemplate(id) {
  if (id === "survey") {
    return {
      id, name: TEMPLATE_NAMES[id], version: 1,
      sections: { survey: structuredClone(DEFAULT_SURVEY_QUESTIONS) },
      retired: [],
      changes: [{ version: 1, type: "default" }],
    };
  }
  if (!TEMPLATE_NAMES[id]) throw new Error("Unknown template.");
  const sections = {};
  for (const d of DEPARTMENTS) sections["department:" + d.id] = structuredClone(DEPARTMENT_QUESTIONS[d.id]);
  sections.behavior = structuredClone(BEHAVIOR_QUESTIONS);
  sections.core = structuredClone(CORE_QUESTIONS);
  sections.goals = structuredClone(DEFAULT_GOAL_FIELDS);
  sections.feedback = FEEDBACK.self.map((text, i) => ({ id: "feedback-" + (i + 1), self: text, manager: FEEDBACK.manager[i] }));
  return { id, name: TEMPLATE_NAMES[id], version: 1, sections, retired: [], changes: [{ version: 1, type: "default" }] };
}

export function templateQuestions(template, departmentId) {
  return [
    ...template.sections["department:" + departmentId],
    ...template.sections.behavior,
    ...template.sections.core,
  ];
}

export function estimatedSeconds(template, departmentId = "operations") {
  if (template.id === "survey") return template.sections.survey.length * 30;
  return templateQuestions(template, departmentId).length * 45 + 180 + 120;
}

export function estimateLabel(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return "About " + minutes + (minutes === 1 ? " minute" : " minutes");
}

function clean(value, name, limit = TEMPLATE_LIMITS.text) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(name + " is required.");
  if (text.length > limit) throw new Error(name + " must be " + limit + " characters or fewer.");
  return text;
}

export function createTemplateStore() {
  let history = new Map();
  let serial = 0;

  function resetAll() {
    history = new Map(Object.keys(TEMPLATE_NAMES).map((id) => [id, [defaultTemplate(id)]]));
    // Keep serial increasing so a new question never reuses an old identifier.
  }
  resetAll();

  function get(id, version) {
    const list = history.get(id);
    if (!list) throw new Error("Unknown template.");
    const found = version === undefined ? list[list.length - 1] : list.find((t) => t.version === version);
    if (!found) throw new Error("Unknown template version.");
    return structuredClone(found);
  }

  function requireHR(role) {
    if (role !== "HR") throw new Error("Only HR can edit templates.");
  }

  function commit(next, change) {
    next.version += 1;
    next.changes.push({ version: next.version, ...change });
    history.get(next.id).push(next);
    return structuredClone(next);
  }

  function fields(template, section, input, existing = null, trend = "keep") {
    const id = existing?.id || "custom-" + (++serial);
    if (section === "survey") {
      const text = clean(input.text, "Question");
      const followUp = input.followUp || null;
      if (followUp && !PREVIOUS_SURVEY_ACTIONS.some((a) => a.id === followUp)) throw new Error("Choose a valid previous survey action.");
      let trendId = existing?.trendId || id;
      if (existing && trend === "new" && text !== existing.text) trendId = id + "-v" + (template.version + 1);
      return { id, text, trendId, followUp };
    }
    if (section === "goals") {
      return {
        id,
        label: clean(input.label, "Field name", TEMPLATE_LIMITS.label),
        prompt: clean(input.prompt, "Prompt"),
      };
    }
    const self = clean(input.self, "Self-review wording");
    const manager = clean(input.manager, "Manager wording");
    if (section === "feedback") return { id, self, manager };
    let label;
    if (section.startsWith("department:")) label = "Department · " + departmentById(section.slice(11)).name;
    else if (section === "behavior") label = "Behaviors";
    else {
      const rawLabel = String(input.label ?? "").replace(/^Core value · /, "");
      const custom = rawLabel ? clean(rawLabel, "Core value", TEMPLATE_LIMITS.label) : "";
      label = custom ? "Core value · " + custom : existing?.label || "Core value · Additional value";
    }
    return { id, section: section.startsWith("department:") ? "department" : section, label, self, manager };
  }

  function edit(id, section, action, role) {
    requireHR(role);
    const next = get(id);
    const list = next.sections[section];
    if (!list) throw new Error("Unknown template section.");
    const change = action(next, list);
    if (!change) return next;
    return commit(next, { section, ...change });
  }

  return {
    get,
    current: (id) => get(id),
    versions: (id) => (history.get(id) || []).map((t) => ({ version: t.version, changes: structuredClone(t.changes[t.changes.length - 1]) })),
    add(id, section, input, role) {
      return edit(id, section, (next, list) => {
        if (list.length >= TEMPLATE_LIMITS.questionsPerSection) {
          throw new Error("A section can have up to " + TEMPLATE_LIMITS.questionsPerSection + " active questions.");
        }
        const item = fields(next, section, input);
        list.push(item);
        return { type: "added", questionId: item.id, trendId: item.trendId || null };
      }, role);
    },
    reword(id, section, questionId, input, role, trend = "keep") {
      return edit(id, section, (next, list) => {
        const index = list.findIndex((q) => q.id === questionId);
        if (index < 0) throw new Error("Unknown question.");
        if (!["keep", "new"].includes(trend)) throw new Error("Choose how to handle the trend.");
        const old = list[index];
        const item = fields(next, section, { ...old, ...input }, old, trend);
        if (JSON.stringify(old) === JSON.stringify(item)) return null;
        list[index] = item;
        if (section === "survey" && item.trendId !== old.trendId) {
          next.retired.push({ section, item: old, version: next.version + 1, reason: "New meaning" });
        }
        return {
          type: section === "survey" && item.trendId !== old.trendId ? "new-trend" : "reworded",
          questionId,
          trendId: item.trendId || null,
          previousTrendId: old.trendId || null,
        };
      }, role);
    },
    move(id, section, questionId, direction, role) {
      return edit(id, section, (next, list) => {
        const index = list.findIndex((q) => q.id === questionId);
        if (index < 0) throw new Error("Unknown question.");
        if (![-1, 1].includes(direction)) throw new Error("Choose up or down.");
        const target = index + direction;
        if (target < 0 || target >= list.length) return null;
        [list[index], list[target]] = [list[target], list[index]];
        return { type: "reordered", questionId };
      }, role);
    },
    retire(id, section, questionId, role) {
      return edit(id, section, (next, list) => {
        const index = list.findIndex((q) => q.id === questionId);
        if (index < 0) throw new Error("Unknown question.");
        if (list.length <= 1) throw new Error("Each section must keep at least one question.");
        const [item] = list.splice(index, 1);
        next.retired.push({ section, item, version: next.version + 1, reason: "Retired" });
        return { type: "retired", questionId, trendId: item.trendId || null };
      }, role);
    },
    reset(id, role) {
      requireHR(role);
      const current = get(id);
      const next = defaultTemplate(id);
      next.version = current.version;
      next.retired = structuredClone(current.retired);
      next.changes = structuredClone(current.changes);
      if (id === "survey") {
        const restored = new Set(next.sections.survey.map((q) => q.trendId));
        for (const q of current.sections.survey) {
          if (!restored.has(q.trendId)) next.retired.push({ section: "survey", item: q, version: current.version + 1, reason: "Reset to default" });
        }
      }
      return commit(next, { type: "reset" });
    },
    clearAll: resetAll,
  };
}

export const templates = createTemplateStore();

export function templateIdForCycle(cycle, cycling) {
  if (cycling?.templateId) return cycling.templateId;
  return ["quarterly", "semiannual", "annual", "intro"].includes(cycle) ? cycle : "annual";
}

export function resolveTemplate(review) {
  if (review?.template) {
    if (typeof review.template === "object" && review.template.sections) return review.template;
    return templates.get(review.template.id, review.template.version);
  }
  return null;
}
