import { templates } from "./templates.js";
import { DEPARTMENTS, ROSTER, DEMO_TODAY_ISO, CYCLES, departmentById, formatDate } from "./data.js";
import { SCHEDULE_CONFIG as C } from "./schedule-config.js";

export const HOUR = 3600000;
export const DAY = 24 * HOUR;
export const CADENCE_MONTHS = { quarterly: 3, semiannual: 6, annual: 12 };

export function validStartDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value &&
    value >= "1970-01-01" && value <= "2099-12-31";
}

export function addDays(iso, days) {
  return new Date(Date.parse(iso + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
}

// Always count from the original start date, so month-end dates do not drift.
export function addMonths(iso, months) {
  const [y, m, d] = iso.split("-").map(Number);
  const index = y * 12 + m - 1 + months;
  const year = Math.floor(index / 12);
  const month = index % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
}

const at = (date) => date + "T09:00:00.000Z";
export const dateOf = (time) => new Date(time).toISOString().slice(0, 10);
export function formatTime(time) {
  if (time === null || time === undefined || time === "") return "";
  const d = new Date(time);
  return formatDate(dateOf(d)) + ", " + d.toISOString().slice(11, 16) + " UTC";
}

function makeReview(kind, dueDate, cadence) {
  return {
    kind,
    cadence,
    title: kind === "intro" ? "90-day introductory review" : CYCLES[cadence].name + " review",
    opensAt: Date.parse(at(addDays(dueDate, -C.opensDaysBeforeDue))),
    dueAt: Date.parse(at(dueDate)),
  };
}

export function calculateSchedule(startDate, cadence, through) {
  if (!startDate) return [];
  if (!validStartDate(startDate)) throw new Error("Enter a valid start date.");
  if (!CADENCE_MONTHS[cadence]) throw new Error("Choose a review cadence.");
  const limit = typeof through === "number" ? through : Date.parse(at(through));
  const introOpen = addDays(startDate, C.introductoryDay);
  const intro = makeReview("intro", addDays(introOpen, C.opensDaysBeforeDue), "quarterly");
  intro.cadence = cadence;
  const result = [intro];
  for (let n = 1; ; n++) {
    const due = addMonths(startDate, n * CADENCE_MONTHS[cadence]);
    const review = makeReview("regular", due, cadence);
    if (review.opensAt > limit) break;
    // Regular reviews begin after the introductory review opens.
    if (review.opensAt <= intro.opensAt) continue;
    result.push(review);
  }
  return result;
}

function seededPeople() {
  const cycles = ["annual", "semiannual", "quarterly"];
  return ROSTER.map((e, i) => {
    const di = DEPARTMENTS.findIndex((d) => d.id === e.department);
    const within = ROSTER.filter((x, j) => j < i && x.department === e.department).length;
    let cadence = cycles[(within + di) % 3];
    // Choose a recent or upcoming due date, then count back whole cycles.
    const offsets = [-1, -2, 0, -10, 5, 12, 19, -1, 27, 40, -3, 2];
    let offset = offsets[(within + di * 2) % offsets.length];
    const due = addDays(DEMO_TODAY_ISO, offset);
    cadence = cadence || "annual";
    let startDate = addMonths(due, -CADENCE_MONTHS[cadence] * (cadence === "quarterly" ? 3 : 2));
    if (e.id === "jordan-pike") {
      cadence = "annual";
      startDate = "2025-01-19"; // opens Jan 5, 2027; due Jan 19, 2027
    } else if (e.id === "samira-holt") {
      cadence = "quarterly";
      startDate = "2026-10-08"; // introductory review opens Jan 6, 2027
    } else if (e.id === "chris-bell") {
      cadence = "semiannual";
      startDate = "";
    } else if (e.id === "avery-quinn") {
      cadence = "annual";
      startDate = "2024-02-29";
    }
    return { ...e, startDate, cadence };
  });
}

export function createScheduler(options = {}) {
  const initial = Date.parse(at(options.today || DEMO_TODAY_ISO));
  let now, people, reviews, notices, serial;

  function insert(p, item) {
    const review = {
      ...item,
      id: "scheduled-" + (++serial),
      employeeId: p.id,
      department: p.department,
      opened: false,
      completedAt: null,
      submitted: { self: false, manager: false },
      events: {},
      historical: false,
    };
    reviews.push(review);
    return review;
  }

  const horizon = () => now + 400 * DAY;

  function timeline(r) {
    return [
      { type: "opened", time: r.opensAt },
      ...C.reminderHours.map((hours) => ({ type: "reminder-" + hours, time: r.dueAt - hours * HOUR })),
      { type: "overdue", time: r.dueAt + 1 },
    ];
  }

  function deliver(r, type, recipient, time, keep = true) {
    const key = type + ":" + recipient;
    if (r.events[key]) return;
    const stopped = r.completedAt !== null || (type.startsWith("reminder-") && r.submitted[recipient]);
    r.events[key] = stopped ? "stopped" : "sent";
    if (stopped || !keep) return;
    const p = people.get(r.employeeId);
    const d = departmentById(p.department);
    const subject = type === "opened" ? r.title + " is open"
      : type === "overdue" ? r.title + " is overdue"
      : "Reminder: " + r.title + " is due in " + type.slice(9) + " hours";
    notices.push({
      key: r.id + ":" + key,
      reviewId: r.id, employeeId: p.id, type, recipient, time,
      to: recipient === "self" ? p.name : recipient === "manager" ? d.manager : "HR",
      subject,
      text: p.name + " · " + r.title + " · Due " + formatTime(r.dueAt),
    });
  }

  function pinTemplate(r) {
    if (r.template) return;
    const id = r.kind === "intro" ? "intro" : r.cadence;
    r.template = { id, version: templates.get(id).version };
  }

  function processReview(r) {
    if (r.completedAt !== null) return;
    for (const event of timeline(r)) {
      if (event.time > now) continue;
      if (event.type === "opened" && !r.opened) {
          r.opened = true;
          pinTemplate(r);
        }
      const recipients = event.type === "overdue" ? ["hr"] : ["self", "manager"];
      for (const recipient of recipients) deliver(r, event.type, recipient, event.time);
    }
  }

  function generate(p, from, includeOpen = false) {
    if (!p.startDate) return;
    const mine = reviews.filter((r) => r.employeeId === p.id);
    for (const item of calculateSchedule(p.startDate, p.cadence, horizon())) {
      const currentlyOpen = includeOpen && item.opensAt <= now && item.dueAt >= now &&
        !(item.kind === "intro" && p.introBeforeHistory);
      if (item.opensAt < from && !currentlyOpen) continue;
      if (item.kind === "intro" && mine.some((r) => r.kind === "intro")) continue;
      if (mine.some((r) => r.kind !== "manual" && (r.opensAt === item.opensAt || r.dueAt === item.dueAt))) continue;
      const created = insert(p, item);
      processReview(created);
      mine.push(created);
    }
    p.generatedThrough = horizon();
  }

  function extend() {
    for (const p of people.values()) {
      if (!p.startDate || p.generatedThrough >= horizon()) continue;
      const last = reviews.filter((r) => r.employeeId === p.id && r.kind !== "manual").reduce((n, r) => Math.max(n, r.opensAt), -Infinity);
      generate(p, Math.max(now, last + 1, p.scheduleFrom ?? -Infinity));
    }
  }

  function initialize() {
    now = initial;
    reviews = [];
    notices = [];
    serial = 0;
    people = new Map((options.people || seededPeople()).map((p) => [p.id, { ...p }]));
    const historyStart = Date.parse((new Date(now).getUTCFullYear() - 1) + "-01-01T00:00:00Z");
    let index = 0;
    for (const p of people.values()) {
      const i = index++;
      if (!p.startDate) continue;
      if (options.custom) {
        generate(p, -Infinity);
        continue;
      }
      for (const item of calculateSchedule(p.startDate, p.cadence, horizon())) {
        if (item.dueAt < historyStart) continue;
        const r = insert(p, item);
        if (r.opensAt > now) continue;
        r.opened = true;
        r.historical = true;
        r.template = { id: r.kind === "intro" ? "intro" : r.cadence, version: 1 };

        let completed = null;
        const currentYear = new Date(now).getUTCFullYear();
        const yearStart = Date.parse(currentYear + "-01-01T00:00:00Z");
        const dueSoonInPast = now - r.dueAt <= 45 * DAY;
        const departmentDelay = p.department === "technology" || p.department === "finance";

        if (r.dueAt < yearStart && !dueSoonInPast) {
          completed = r.dueAt + ((i % (departmentDelay ? 3 : 6) === 0) ? 2 : -2) * DAY;
        } else if (r.dueAt <= now) {
          if (r.dueAt >= yearStart) {
            // Some reviews due at the start of this year were already completed.
            const finishBeforeDue = departmentDelay ? i % 3 === 0 : i % 3 !== 0;
            if (finishBeforeDue) completed = r.dueAt;
            else if (i % 2 === 0 && now > r.dueAt) completed = Math.min(now, r.dueAt + DAY);
          } else if (i % 3 === 0) {
            completed = Math.min(now, yearStart + 10 * HOUR);
          } else if (i % 3 === 1) {
            completed = r.dueAt - DAY;
          }
        } else if (i % 4 === 0 && r.opensAt <= now) {
          const possible = Math.max(r.opensAt, yearStart + 11 * HOUR);
          if (possible <= now && i % 2 === 0) completed = possible;
        }

        if (completed !== null && completed > now) completed = null;
        for (const event of timeline(r)) {
          if (event.time > now) continue;
          if (completed !== null && event.time > completed) continue;
          const keep = event.time >= now - 30 * DAY;
          for (const recipient of event.type === "overdue" ? ["hr"] : ["self", "manager"]) {
            deliver(r, event.type, recipient, event.time, keep);
          }
        }
        if (completed !== null) {
          r.completedAt = completed;
          r.submitted = { self: true, manager: true };
        }
      }
      // Mark an introductory review as already held even when it predates the displayed history.
      const intro = calculateSchedule(p.startDate, p.cadence, horizon())[0];
      if (intro && intro.dueAt < historyStart) p.introBeforeHistory = true;
      p.generatedThrough = horizon();
    }
  }

  initialize();

  function view(r) {
    const p = people.get(r.employeeId);
    let status = !r.opened ? "upcoming" : now > r.dueAt ? "overdue" : "open";
    if (r.completedAt !== null) status = r.kind === "manual" ? "completed-manual" :  r.completedAt > r.dueAt ? "completed-late" : "completed";
    return {
      ...structuredClone(r),
      status,
      employeeName: p.name,
      reminders: C.reminderHours.map((hours) => ({
        hours,
        time: r.dueAt - hours * HOUR,
        recipients: Object.fromEntries(["self", "manager"].map((recipient) => [
          recipient,
          r.events["reminder-" + hours + ":" + recipient] ||
            (r.completedAt !== null || r.submitted[recipient] ? "stopped" : "pending"),
        ])),
      })),
    };
  }

  return {
    now: () => now,
    people: () => [...people.values()].map((p) => ({ ...p })),
    person: (id) => people.has(id) ? { ...people.get(id) } : undefined,
    reviews: (id) => reviews.filter((r) => !id || r.employeeId === id).sort((a, b) => a.opensAt - b.opensAt).map(view),
    get(id) {
      const r = reviews.find((x) => x.id === id);
      return r ? view(r) : undefined;
    },
    notices: () => notices.map((n) => ({ ...n })).sort((a, b) => b.time - a.time),
    setEmployee(id, { startDate, cadence }, role = "HR") {
      if (role !== "HR") throw new Error("Only HR can edit start dates and review cadence.");
      const p = people.get(id);
      if (!p) throw new Error("Unknown employee.");
      if (!validStartDate(startDate)) throw new Error("Enter a valid start date between 1970 and 2099.");
      if (!CADENCE_MONTHS[cadence]) throw new Error("Choose a review cadence.");
      if (p.startDate === startDate && p.cadence === cadence) return;
      p.startDate = startDate;
      p.cadence = cadence;
      p.scheduleFrom = now;
      reviews = reviews.filter((r) => r.employeeId !== id || r.opened);
      // Hiring date corrections never create a second introductory review.
      const intro = calculateSchedule(startDate, cadence, horizon())[0];
      const noticeCount = notices.length;
      generate(p, now, true);
      // Notices for a review already open are sent when HR saves the new date.
      for (const n of notices.slice(noticeCount)) n.time = now;
      if (p.introBeforeHistory) {
        reviews = reviews.filter((r) => !(r.employeeId === id && r.kind === "intro" && !r.opened && r.opensAt === intro.opensAt));
      }
    },
    advanceTo(time) {
      if (!Number.isFinite(time) || time < now) throw new Error("The simulated clock can only move forward.");
      // Extend in stages so a long jump still processes every intermediate review.
      while (time - now > 365 * DAY) {
        now += 365 * DAY;
        for (const r of reviews) processReview(r);
        extend();
      }
      now = time;
      for (const r of reviews) processReview(r);
      extend();
    },
    nextEvent(id) {
      let next = Infinity;
      for (const r of reviews) {
        if ((id && r.employeeId !== id) || r.completedAt !== null) continue;
        for (const e of timeline(r)) {
          if (e.time <= now || e.time >= next) continue;
          if (e.type.startsWith("reminder-") && r.submitted.self && r.submitted.manager) continue;
          next = e.time;
        }
      }
      return Number.isFinite(next) ? next : null;
    },
    markSide(id, side, complete) {
      const r = reviews.find((x) => x.id === id);
      if (!r || !r.opened || r.completedAt !== null || !["self", "manager"].includes(side)) return;
      processReview(r);
      r.submitted[side] = Boolean(complete);
    },
    complete(id) {
      const r = reviews.find((x) => x.id === id);
      if (!r || !r.opened) throw new Error("This scheduled review has not opened.");
      if (r.completedAt !== null) return;
      processReview(r);
      r.completedAt = now;
      r.submitted = { self: true, manager: true };
    },
    recordManual(employeeId, cycle) {
      const p = people.get(employeeId);
      if (!p || !CADENCE_MONTHS[cycle]) throw new Error("Unknown employee or review cycle.");
      const linked = new Set(reviews.filter((x) => x.kind === "manual" && x.scheduledReviewId).map((x) => x.scheduledReviewId));
      const candidates = reviews.filter((x) => x.employeeId === employeeId && x.kind !== "manual" &&
        x.cadence === cycle && x.opened && x.completedAt === null && !linked.has(x.id))
        .sort((a, b) => a.dueAt - b.dueAt);
      const scheduled = candidates.find((x) => now <= x.dueAt) || candidates[candidates.length - 1];
      const r = insert(p, {
        kind: "manual", cadence: cycle, title: CYCLES[cycle].name + " review (manual)",
        opensAt: now, dueAt: scheduled ? scheduled.dueAt : now,
        scheduledReviewId: scheduled ? scheduled.id : null,
      });
      r.opened = true;
      r.completedAt = now;
      r.submitted = { self: true, manager: true };
      r.status = "completed";
      return r.id;
    },
    reset: initialize,
  };
}

export const scheduler = createScheduler();
