import { DEPARTMENTS } from "./data.js";
import { templates as defaultTemplates } from "./templates.js";

// Change the anonymity rule here. Every survey report uses this setting.
export const SURVEY_PRIVACY = Object.freeze({ minimumResponses: 5 });
export const NO_DEPARTMENT = "Prefer not to say";
export const SURVEY_GROUPS = [...new Set(DEPARTMENTS.map((d) => d.surveyGroup)), NO_DEPARTMENT];

export function surveyGroup(department) {
  if (!department || department === NO_DEPARTMENT) return NO_DEPARTMENT;
  const found = DEPARTMENTS.find((d) => d.id === department || d.surveyGroup === department);
  if (!found) throw new Error("Choose a valid department.");
  return found.surveyGroup;
}

const average = (sum, count) => Math.round((sum / count) * 100) / 100;

function metric(items) {
  const count = items.reduce((n, x) => n + (x?.count || 0), 0);
  const sum = items.reduce((n, x) => n + (x?.sum || 0), 0);
  return { count, sum, average: average(sum, count) };
}

export function createSurveyStore(templateStore = defaultTemplates, privacy = SURVEY_PRIVACY) {
  let rounds = [];

  function round(id) {
    const r = rounds.find((x) => x.id === id);
    if (!r) throw new Error("Unknown survey.");
    return r;
  }

  function validateAnswer(q, value) {
    if (!q) throw new Error("This question is not part of this survey version.");
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new Error("Choose a rating from 1 to 5.");
  }

  function addAggregate(id, department, count, answers, comments = 0) {
    const r = round(id);
    const group = surveyGroup(department);
    const questions = new Map(r.template.sections.survey.map((q) => [q.id, q]));
    if (!Number.isInteger(count) || count < 1) throw new Error("Invalid response count.");
    for (const [questionId, a] of Object.entries(answers)) {
      if (!questions.has(questionId)) throw new Error("This question is not part of this survey version.");
      if (!a || !Number.isInteger(a.count) || a.count < 0 || a.count > count ||
          !Number.isFinite(a.sum) || a.sum < a.count || a.sum > a.count * 5) {
        throw new Error("Invalid survey answer.");
      }
    }
    if (!Number.isInteger(comments) || comments < 0 || comments > count) throw new Error("Invalid comment count.");
    r.participation.set(group, r.participation.get(group) + count);
    const totals = r.answers.get(group);
    for (const [questionId, a] of Object.entries(answers)) {
      const trendId = questions.get(questionId).trendId;
      const total = totals.get(trendId) || { count: 0, sum: 0 };
      total.count += a.count;
      total.sum += a.sum;
      totals.set(trendId, total);
    }
    r.comments.set(group, r.comments.get(group) + comments);
  }

  function report(id) {
    const r = round(id);
    const min = privacy.minimumResponses;
    let suppressOverall = false;
    const visible = new Set(SURVEY_GROUPS.filter((g) => r.participation.get(g) >= min));
    const hidden = () => SURVEY_GROUPS.filter((g) => !visible.has(g));
    const responded = SURVEY_GROUPS.reduce((n, g) => n + r.participation.get(g), 0);

    // Company participation includes everyone. If only one group is hidden,
    // hide another group too, so subtracting the visible groups cannot isolate it.
    const eligible = new Set(visible);
    if (hidden().length > 0) {
      const candidates = [...visible].sort((a, b) => r.participation.get(a) - r.participation.get(b));
      while (candidates.length && (hidden().length < 2 ||
        hidden().reduce((n, g) => n + r.participation.get(g), 0) < min)) {
        visible.delete(candidates.shift());
      }
    }
    // If complementary suppression would remove every group, keep eligible groups'
    // own results and withhold company-wide participation instead.
    if (hidden().length === SURVEY_GROUPS.length && eligible.size > 0) {
      for (const g of eligible) visible.add(g);
      suppressOverall = true;
    }
    const remaining = hidden();
    const remainingCount = remaining.reduce((n, g) => n + r.participation.get(g), 0);
    const participationSafe = !suppressOverall && (remaining.length === 0 || (remaining.length >= 2 && remainingCount >= min));
    const invited = DEPARTMENTS.reduce((n, d) => n + d.headcount, 0);
    const invitedFor = (g) => DEPARTMENTS.filter((d) => d.surveyGroup === g).reduce((n, d) => n + d.headcount, 0);

    const groups = SURVEY_GROUPS.map((g) => {
      if (!visible.has(g)) {
        return {
          name: g, hidden: true,
          protectedByNoDepartment: r.participation.get(NO_DEPARTMENT) < min &&
            hidden().some((name) => name !== NO_DEPARTMENT),
          participation: null,
          questions: r.template.sections.survey.map((q) => ({ id: q.id, trendId: q.trendId, text: q.text, hidden: true })),
          overall: null, comments: null,
        };
      }
      const questions = r.template.sections.survey.map((q) => {
        const a = r.answers.get(g).get(q.trendId);
        return a && a.count >= min
          ? { id: q.id, trendId: q.trendId, text: q.text, hidden: false, ...metric([a]) }
          : { id: q.id, trendId: q.trendId, text: q.text, hidden: true };
      });
      const visibleQuestions = questions.filter((q) => !q.hidden);
      const comments = r.comments.get(g);
      return {
        name: g, hidden: false,
        participation: {
          responded: r.participation.get(g),
          invited: g === NO_DEPARTMENT ? null : invitedFor(g),
          rate: g === NO_DEPARTMENT ? null : Math.round(r.participation.get(g) / invitedFor(g) * 100),
        },
        questions,
        overall: visibleQuestions.length ? metric(visibleQuestions) : null,
        comments: comments >= min ? comments : null,
      };
    });

    const shown = groups.filter((g) => !g.hidden);
    const companyQuestions = r.template.sections.survey.map((q, i) => {
      const parts = shown.map((g) => g.questions[i]).filter((x) => !x.hidden);
      return parts.length
        ? { id: q.id, trendId: q.trendId, text: q.text, hidden: false, ...metric(parts) }
        : { id: q.id, trendId: q.trendId, text: q.text, hidden: true };
    });
    const companyOverall = companyQuestions.filter((q) => !q.hidden);
    const commentGroups = shown.filter((g) => g.comments !== null);
    return {
      id: r.id,
      version: r.template.version,
      groups,
      company: {
        scoreLabel: "Company scores include only groups with " + min + " or more responses.",
        participation: participationSafe
          ? { responded, invited, rate: Math.round(responded / invited * 100) }
          : null,
        participationGroups: shown.reduce((n, g) => n + g.participation.responded, 0),
        questions: companyQuestions,
        overall: companyOverall.length ? metric(companyOverall) : null,
        comments: commentGroups.length ? commentGroups.reduce((n, g) => n + g.comments, 0) : null,
      },
    };
  }

  return {
    open() {
      const template = templateStore.get("survey");
      const r = {
        id: "survey-round-" + (rounds.length + 1),
        template,
        participation: new Map(SURVEY_GROUPS.map((g) => [g, 0])),
        answers: new Map(SURVEY_GROUPS.map((g) => [g, new Map()])),
        comments: new Map(SURVEY_GROUPS.map((g) => [g, 0])),
      };
      rounds.push(r);
      return { id: r.id, template: structuredClone(template) };
    },
    form(id) {
      const r = round(id);
      return { id: r.id, template: structuredClone(r.template) };
    },
    submit(id, department, answers, hasComment = false) {
      const r = round(id);
      const questions = new Map(r.template.sections.survey.map((q) => [q.id, q]));
      const aggregates = {};
      for (const [questionId, value] of Object.entries(answers)) {
        validateAnswer(questions.get(questionId), value);
        aggregates[questionId] = { count: 1, sum: value };
      }
      addAggregate(id, department, 1, aggregates, hasComment ? 1 : 0);
    },
    seed: addAggregate,
    report,
    reports: () => rounds.map((r) => report(r.id)),
    trends() {
      const series = new Map();
      const versions = templateStore.versions("survey");
      for (const { version, changes } of versions) {
        const t = templateStore.get("survey", version);
        const active = new Set(t.sections.survey.map((q) => q.trendId));
        for (const s of series.values()) {
          if (!active.has(s.trendId) && s.ended === null) s.ended = version;
        }
        for (const q of t.sections.survey) {
          if (!series.has(q.trendId)) {
            series.set(q.trendId, {
              trendId: q.trendId, text: q.text, started: version, ended: null, points: [], markers: [],
            });
          }
          const s = series.get(q.trendId);
          s.ended = null;
          s.text = q.text;
        }
      }
      for (const { version, changes } of versions) {
        const t = templateStore.get("survey", version);
        const previous = version > 1 ? templateStore.get("survey", version - 1) : null;
        for (const s of series.values()) {
          const now = t.sections.survey.find((q) => q.trendId === s.trendId);
          const before = previous?.sections.survey.find((q) => q.trendId === s.trendId);
          if (version === 1) continue;
          if (now || before) {
            let label = "Template v" + version;
            if (!before && now) label += ": trend started";
            else if (before && !now) label += ": trend ended";
            else if (before.text !== now.text) label += ": wording updated";
            else label += ": template changed";
            s.markers.push({ version, label, type: changes.type });
          }
        }
      }
      for (const r of rounds) {
        const result = report(r.id);
        for (const q of result.company.questions) {
          series.get(q.trendId)?.points.push({
            round: r.id, version: r.template.version,
            average: q.hidden ? null : q.average,
            count: q.hidden ? null : q.count,
          });
        }
      }
      return [...series.values()];
    },
    clearAll() { rounds = []; },
  };
}

export const surveys = createSurveyStore();
