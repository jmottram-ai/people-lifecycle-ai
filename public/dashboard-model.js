import { DEPARTMENTS } from "./data.js";
import { SCHEDULE_CONFIG as C } from "./schedule-config.js";

const DAY = 86400000;
const percent = (a, b) => b ? Math.round((a / b) * 100) : 0;

export function reportingGroups() {
  const groups = [];
  for (const d of DEPARTMENTS) {
    const small = d.headcount < C.minimumDepartmentSize;
    const name = small ? d.surveyGroup : d.name;
    let group = groups.find((g) => g.name === name);
    if (!group) {
      group = { name, departments: [], combined: false };
      groups.push(group);
    }
    group.departments.push(d.id);
    group.combined = group.departments.length > 1;
  }
  return groups;
}

export function reviewDashboard(scheduler) {
  const now = scheduler.now();
  const year = new Date(now).getUTCFullYear();
  const people = scheduler.people();
  const reviews = scheduler.reviews();
  const isOpen = (r) => r.opened && r.completedAt === null;
  const completedThisYear = (r) => r.completedAt !== null && new Date(r.completedAt).getUTCFullYear() === year;

  function summarize(members) {
    const ids = new Set(members.map((p) => p.id));
    const list = reviews.filter((r) => ids.has(r.employeeId));
    const open = list.filter(isOpen);
    const overdue = open.filter((r) => r.status === "overdue");
    const completed = list.filter(completedThisYear);
    const completedEmployees = new Set(completed.map((r) => r.employeeId)).size;
    const manualOnTime = (r) => {
      const scheduled = r.scheduledReviewId && reviews.find((x) => x.id === r.scheduledReviewId &&
        x.kind !== "manual" && x.employeeId === r.employeeId);
      return Boolean(scheduled && r.completedAt <= scheduled.dueAt);
    };
    const rated = completed.filter((r) => r.kind !== "manual" || manualOnTime(r));
    const onTime = rated.filter((r) => r.completedAt <= r.dueAt).length;
    const late = rated.length - onTime;
    const upcoming = list.filter((r) => !r.opened && r.opensAt > now && r.opensAt <= now + C.upcomingDays * DAY);
    const dueThisWeek = open.filter((r) => r.dueAt >= now && r.dueAt <= now + 7 * DAY);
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
      upcoming: upcoming.length,
      dueThisWeek: dueThisWeek.length,
    };
  }

  const company = summarize(people);
  const groups = reportingGroups().map((g) => {
    const stats = summarize(people.filter((p) => g.departments.includes(p.department)));
    const total = stats.onTime + stats.late + stats.overdue;
    const belowTarget = total > 0 && (stats.onTime * 100 / total) < C.onTimeTarget;
    const parts = [];
    if (stats.overdue) parts.push(stats.overdue + " overdue");
    if (stats.dueThisWeek) parts.push(stats.dueThisWeek + " due in the next 7 days");
    if (stats.late) parts.push(stats.late + " completed late this year");
    const remaining = stats.employees - stats.completedEmployees;
    let prompt = "";
    if (belowTarget) {
      prompt = (parts.length ? parts.join(", ") + ". " : "") +
        "Ask the manager what would help the team complete reviews on time.";
    }
    return { ...g, ...stats, belowTarget, prompt };
  });
  groups.sort((a, b) => a.completionRate - b.completionRate || b.overdue - a.overdue || a.name.localeCompare(b.name));

  return {
    year,
    now,
    target: C.onTimeTarget,
    company,
    groups,
    lists: {
      open: reviews.filter(isOpen).sort((a, b) => a.dueAt - b.dueAt),
      overdue: reviews.filter((r) => isOpen(r) && r.status === "overdue").sort((a, b) => a.dueAt - b.dueAt),
      completed: reviews.filter(completedThisYear).sort((a, b) => b.completedAt - a.completedAt),
      upcoming: reviews.filter((r) => !r.opened && r.opensAt > now && r.opensAt <= now + C.upcomingDays * DAY)
        .sort((a, b) => a.opensAt - b.opensAt),
    },
  };
}
