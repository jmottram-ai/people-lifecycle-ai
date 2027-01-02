// Pure, deterministic Branch & Department Rollup model.
// Uses existing synthetic departments, scheduler reviews, coaching records, and anonymous survey reports.

import { DEPARTMENTS } from "./data.js";
import { SURVEY_PRIVACY } from "./survey-model.js";

const percent = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// Synthetic branches mapped cleanly to the existing synthetic departments of Northvale Works.
// Oakridge Depot maps to Marketing & Administration (4 seeded survey responses < 5) so the
// anonymity threshold is exercised cleanly in both Branch and Department views.
export const BRANCHES = Object.freeze([
  {
    id: "northvale-central",
    name: "Northvale Central",
    scope: "Operations & Customer Care",
    departments: ["operations", "customer-care"],
    surveyGroups: ["Operations", "Customer Care"],
    ownerRole: "Branch Manager",
  },
  {
    id: "cedar-ridge",
    name: "Cedar Ridge",
    scope: "Finance",
    departments: ["finance"],
    surveyGroups: ["Finance"],
    ownerRole: "Finance Manager",
  },
  {
    id: "pinehurst-hub",
    name: "Pinehurst Hub",
    scope: "Technology",
    departments: ["technology"],
    surveyGroups: ["Technology"],
    ownerRole: "Technology Manager",
  },
  {
    id: "oakridge-depot",
    name: "Oakridge Depot",
    scope: "Marketing & Administration",
    departments: ["marketing", "administration"],
    surveyGroups: ["Marketing & Administration"],
    ownerRole: "HR Partner",
  },
]);

// Deterministic 90-day synthetic coaching baseline per department (count of documented check-ins).
const COACHING_BASELINE = Object.freeze({
  operations: { checkIns90d: 14, compliments: 9, concerns: 5, trend: "Cross-shift handoff clarity" },
  "customer-care": { checkIns90d: 11, compliments: 7, concerns: 4, trend: "Escalation follow-through on urgent tickets" },
  finance: { checkIns90d: 7, compliments: 5, concerns: 2, trend: "Month-end close checklist consistency" },
  technology: { checkIns90d: 6, compliments: 4, concerns: 2, trend: "Release documentation & peer walkthroughs" },
  marketing: { checkIns90d: 3, compliments: 2, concerns: 1, trend: "New-hire 90-day check-in cadence" },
  administration: { checkIns90d: 2, compliments: 2, concerns: 0, trend: "New-hire 90-day check-in cadence" },
});

// Plain-English theme labels mapped from existing survey question trendIds.
const THEME_LABELS = Object.freeze({
  "survey-1": "Role clarity & priorities",
  "survey-2": "Tools & resources to do the job",
  "survey-3": "Manager feedback & support",
  "survey-4": "Recognition for strong work",
  "survey-5": "Career growth & development",
  "survey-6": "Team collaboration",
  "survey-7": "Respectful workplace culture",
  "survey-8": "Workload balance",
  "survey-9": "Leadership communication",
  "survey-10": "Cross-team response speed",
  "survey-11": "Follow-through on past survey feedback",
});

export function themeLabelFor(question) {
  if (!question) return "General engagement";
  return THEME_LABELS[question.trendId] || question.text;
}

// Keep manual reviews excluded from on-time rate unless linked to a scheduled review
// and completed by its due date — identical to dashboard-model.js.
export function summarizeReviewMetrics(scheduler, departmentIds) {
  const now = scheduler.now();
  const year = new Date(now).getUTCFullYear();
  const idSet = new Set(departmentIds);
  const members = scheduler.people().filter((p) => idSet.has(p.department));
  const memberIds = new Set(members.map((p) => p.id));
  const allReviews = scheduler.reviews();
  const list = allReviews.filter((r) => memberIds.has(r.employeeId));

  const isOpen = (r) => r.opened && r.completedAt === null;
  const completedThisYear = (r) => r.completedAt !== null && new Date(r.completedAt).getUTCFullYear() === year;

  const open = list.filter(isOpen);
  const overdue = open.filter((r) => r.status === "overdue");
  const completed = list.filter(completedThisYear);
  const completedEmployees = new Set(completed.map((r) => r.employeeId)).size;

  const manualOnTime = (r) => {
    const scheduled = r.scheduledReviewId && allReviews.find(
      (x) => x.id === r.scheduledReviewId && x.kind !== "manual" && x.employeeId === r.employeeId
    );
    return Boolean(scheduled && r.completedAt <= scheduled.dueAt);
  };
  const rated = completed.filter((r) => r.kind !== "manual" || manualOnTime(r));
  const onTime = rated.filter((r) => r.completedAt <= r.dueAt).length;
  const late = rated.length - onTime;

  return {
    employees: members.length,
    open: open.length,
    overdue: overdue.length,
    completedEmployees,
    completedReviews: completed.length,
    completionRate: percent(completedEmployees, members.length),
    onTime,
    late,
    onTimeRate: rated.length + overdue.length ? percent(onTime, rated.length + overdue.length) : null,
  };
}

function summarizeCoaching(departmentIds, inbox = []) {
  const sessionNotes = inbox.filter(
    (e) => e.kind === "coaching" && departmentIds.includes(e.content?.employee?.department)
  );
  let checkIns = 0;
  let compliments = 0;
  let concerns = 0;
  const trends = [];

  for (const deptId of departmentIds) {
    const base = COACHING_BASELINE[deptId] || { checkIns90d: 0, compliments: 0, concerns: 0, trend: "Regular 1:1 check-ins" };
    checkIns += base.checkIns90d;
    compliments += base.compliments;
    concerns += base.concerns;
    if (!trends.includes(base.trend)) trends.push(base.trend);
  }
  for (const note of sessionNotes) {
    checkIns += 1;
    if (note.content?.type === "Compliment") compliments += 1;
    else concerns += 1;
  }

  const headcount = DEPARTMENTS
    .filter((d) => departmentIds.includes(d.id))
    .reduce((sum, d) => sum + d.headcount, 0);
  const perMonth = Math.round((checkIns / 3) * 10) / 10;
  const perPerson90d = headcount ? Math.round((checkIns / headcount) * 100) / 100 : 0;
  const cadenceLabel = perPerson90d >= 0.75 ? "On pace" : "Needs check-ins";

  return {
    checkIns90d: checkIns,
    sessionAdded: sessionNotes.length,
    perMonth,
    compliments,
    concerns,
    cadenceLabel,
    topTrend: trends[0] || "Regular 1:1 check-ins",
  };
}

function summarizeSurvey(report, surveyGroupNames, minResponses = SURVEY_PRIVACY.minimumResponses) {
  const matched = surveyGroupNames
    .map((name) => report.groups.find((g) => g.name === name))
    .filter(Boolean);

  if (!matched.length || matched.some((g) => g.hidden || !g.participation)) {
    return {
      hidden: true,
      responded: null,
      invited: null,
      rate: null,
      average: null,
      topThemes: [],
      strengthTheme: null,
      focusTheme: null,
    };
  }

  const responded = matched.reduce((sum, g) => sum + g.participation.responded, 0);
  const invited = matched.reduce((sum, g) => sum + (g.participation.invited || 0), 0);
  if (responded < minResponses) {
    return {
      hidden: true,
      responded: null,
      invited: null,
      rate: null,
      average: null,
      topThemes: [],
      strengthTheme: null,
      focusTheme: null,
    };
  }

  const byTrend = new Map();
  for (const g of matched) {
    for (const q of g.questions) {
      if (q.hidden) continue;
      const cur = byTrend.get(q.trendId) || { trendId: q.trendId, text: q.text, label: themeLabelFor(q), sum: 0, count: 0 };
      cur.sum += q.sum;
      cur.count += q.count;
      byTrend.set(q.trendId, cur);
    }
  }
  const themes = [...byTrend.values()]
    .filter((t) => t.count >= minResponses)
    .map((t) => ({
      trendId: t.trendId,
      text: t.text,
      label: t.label,
      average: Math.round((t.sum / t.count) * 100) / 100,
    }));

  const sortedLow = [...themes].sort((a, b) => a.average - b.average || a.label.localeCompare(b.label));
  const sortedHigh = [...themes].sort((a, b) => b.average - a.average || a.label.localeCompare(b.label));

  const overallSum = themes.reduce((s, t) => s + t.average, 0);
  const average = themes.length ? Math.round((overallSum / themes.length) * 100) / 100 : null;

  return {
    hidden: false,
    responded,
    invited,
    rate: percent(responded, invited),
    average,
    focusTheme: sortedLow[0] || null,
    strengthTheme: sortedHigh[0] || null,
    topThemes: sortedLow.slice(0, 2),
  };
}

export function departmentRollupGroups() {
  const groups = [];
  for (const d of DEPARTMENTS) {
    let g = groups.find((x) => x.name === d.surveyGroup);
    if (!g) {
      g = {
        id: "dept-" + d.surveyGroup.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: d.surveyGroup,
        scope: d.manager,
        departments: [],
        surveyGroups: [d.surveyGroup],
        ownerRole: d.surveyGroup === "Marketing & Administration" ? "HR Partner" : d.surveyGroup + " Manager",
      };
      groups.push(g);
    }
    g.departments.push(d.id);
  }
  return groups;
}

export function buildRollup({ scheduler, surveyReport, inbox = [], mode = "branch", minResponses = SURVEY_PRIVACY.minimumResponses }) {
  const definitions = mode === "department" ? departmentRollupGroups() : BRANCHES;
  const rows = definitions.map((def) => {
    const reviews = summarizeReviewMetrics(scheduler, def.departments);
    const coaching = summarizeCoaching(def.departments, inbox);
    const survey = summarizeSurvey(surveyReport, def.surveyGroups, minResponses);
    return {
      id: def.id,
      name: def.name,
      scope: def.scope,
      ownerRole: def.ownerRole,
      departments: def.departments,
      reviews,
      coaching,
      survey,
    };
  });

  const companyReviews = summarizeReviewMetrics(scheduler, DEPARTMENTS.map((d) => d.id));
  const companyCoaching = summarizeCoaching(DEPARTMENTS.map((d) => d.id), inbox);
  const hiddenCount = rows.filter((r) => r.survey.hidden).length;

  // Collect actionable survey themes (from visible groups/company) and coaching trends.
  const themeMap = new Map();
  for (const q of surveyReport.company.questions.filter((x) => !x.hidden)) {
    const label = themeLabelFor(q);
    if (!themeMap.has(label)) {
      themeMap.set(label, {
        kind: "Survey theme",
        label,
        detail: q.text + " (" + q.average.toFixed(1) + "/5)",
        score: q.average,
      });
    }
  }
  const surveyThemes = [...themeMap.values()].sort((a, b) => a.score - b.score || a.label.localeCompare(b.label));

  const coachingTrendMap = new Map();
  for (const row of rows) {
    const t = row.coaching.topTrend;
    if (!coachingTrendMap.has(t)) {
      coachingTrendMap.set(t, {
        kind: "Coaching trend",
        label: t,
        detail: row.name + " · " + row.coaching.perMonth + " check-ins/mo (" + row.coaching.cadenceLabel + ")",
      });
    }
  }
  const coachingTrends = [...coachingTrendMap.values()];

  return {
    mode,
    minResponses,
    hasHiddenGroups: hiddenCount > 0,
    hiddenCount,
    privacyNote: "Some results are hidden to protect small groups.",
    company: {
      reviews: companyReviews,
      coaching: companyCoaching,
      survey: surveyReport.company,
    },
    rows,
    sources: [...surveyThemes.slice(0, 5), ...coachingTrends],
  };
}
