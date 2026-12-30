import { SURVEY_GROUPS } from "./survey-model.js";

export const JUNE_SCORES = Object.freeze({
  "survey-1": 3.8, "survey-2": 3.6, "survey-3": 3.5, "survey-4": 3.7,
  "survey-5": 3.4, "survey-6": 4.0, "survey-7": 4.0, "survey-8": 3.7,
  "survey-9": 3.2, "survey-10": 3.0, "survey-11": 3.4,
});

const CURRENT = [4.0, 3.6, 3.8, 3.7, 3.4, 4.1, 4.0, 3.9, 3.8, 3.0, 3.5];

export function seedSurvey(store, form, { newRound = false } = {}) {
  const counts = newRound ? [8, 7, 6, 5, 5, 5] : [15, 11, 7, 6, 4, 1];
  SURVEY_GROUPS.forEach((group, gi) => {
    const count = counts[gi];
    const answers = {};
    form.template.sections.survey.forEach((q, qi) => {
      const index = Object.keys(JUNE_SCORES).indexOf(q.trendId);
      const base = index >= 0 ? CURRENT[index] : 3.6;
      const variation = [0, 0, -0.2, 0.1, 0, 0][gi];
      const follow = ["survey-10", "survey-11"].includes(q.trendId) ? 0 : variation;
      const value = Math.min(5, Math.max(1, base + follow + (newRound && qi % 2 === 0 ? 0.1 : 0)));
      answers[q.id] = { count, sum: Math.round(count * value) };
    });
    store.seed(form.id, group, count, answers, gi === 0 ? 6 : gi === 1 ? 5 : gi === 2 ? 1 : 0);
  });
}
