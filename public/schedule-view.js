import { templates } from "./templates.js";
import { session, ui, screens, render } from "./app.js";
import { h } from "./dom.js";
import { CYCLES, FIXED_EMPLOYEE_ID, departmentById, formatDate, employeeById } from "./data.js";
import { createDraft } from "./review-session.js";
import { btn, employeeSelect, go, reviewExtensions } from "./reviews.js";
import { scheduler, formatTime, dateOf, addMonths, DAY } from "./schedule.js";

export const SCHEDULE_STATUS = {
  upcoming: "Upcoming",
  open: "Open",
  overdue: "Overdue",
  completed: "Completed on time",
  "completed-manual": "Submitted to HR",
  "completed-late": "Completed late",
};

export const reviewViews = { dashboard: null };
const viewByRole = {};
let selectedId = null;
let message = "";
let error = "";
let noticeLimit = 12;
let noticeFilter = "selected";
let playing = null;

const CADENCE_CYCLES = ["quarterly", "semiannual", "annual"];

function draftKey(reviewId) { return "schedule:" + reviewId; }

session.onReviewChange((event) => {
  if (event.type === "cleared") {
    stop();
    templates.clearAll();
    scheduler.reset();
    return;
  }
  if (!String(event.cycle).startsWith("schedule:")) {
    if (event.type === "submitted" && CADENCE_CYCLES.includes(event.cycle)) {
      scheduler.recordManual(event.employeeId, event.cycle);
    }
    return;
  }
  const id = event.cycle.slice("schedule:".length);
  if (event.type === "submitted") scheduler.complete(id);
  else if (event.type === "saved") scheduler.markSide(id, event.side, event.complete);
});

export function statusTag(status) {
  const cls = status === "overdue" || status === "completed-late" ? "tag-gap"
    : status === "completed" || status === "completed-manual" ? "tag-done"
    : status === "open" ? "tag-info" : "tag-neutral";
  return h("span", { class: cls }, SCHEDULE_STATUS[status]);
}

export function showReviewView(view, employeeId) {
  const role = session.getRole();
  viewByRole[role] = view;
  if (employeeId && (role !== "Employee" || employeeId === FIXED_EMPLOYEE_ID)) selectedId = employeeId;
  stop();
  message = "";
  error = "";
  ui.tool = "reviews";
  go(null);
}
reviewExtensions.showSchedule = () => showReviewView("schedule", ui.employeeId);

export function openScheduledReview(id, side) {
  const role = session.getRole();
  const r = scheduler.get(id);
  if (!r || !r.opened) return;
  if (role === "Employee" && r.employeeId !== FIXED_EMPLOYEE_ID) return;
  if (r.completedAt !== null) return;
  const employee = employeeById(r.employeeId);
  if (!employee) return;
  stop();
  const key = draftKey(id);
  const cadence = r.cadence;
  const dueDate = dateOf(r.dueAt);
  const months = cadence === "quarterly" ? 3 : cadence === "semiannual" ? 6 : 12;
  Object.defineProperty(CYCLES, key, {
    configurable: true,
    value: {
      id: key, name: CYCLES[cadence].name,
      label: r.title + " · due " + formatDate(dueDate),
      tile: "Due " + formatDate(dueDate),
      horizon: "Next " + (months === 12 ? "year" : months + " months"),
      suggestedDate: addMonths(dueDate, months),
      scheduled: true, employeeId: employee.id, cadence, template: r.template,
      scheduledDone: () => scheduler.get(id)?.completedAt !== null && scheduler.get(id) !== undefined,
    },
  });
  ui.employeeId = role === "Employee" ? ui.employeeId : employee.id;
  ui.cycle = key;
  ui.tool = "reviews";
  viewByRole[role] = "review";
  let target = side;
  if (!target) {
    if (role === "Employee") target = "self";
    else if (role === "HR") target = "both";
    else {
      const self = session.readReview(employee.id, key, "self");
      const manager = session.readReview(employee.id, key, "manager");
      target = self?.complete && manager?.complete ? "both" : manager?.complete ? "self" : "manager";
    }
  }
  if (role === "Employee") target = "self";
  if (target !== "both" && role !== "HR" && !session.readReview(employee.id, key, target)) {
    session.saveReview(employee.id, key, target, createDraft(employee, key));
  }
  if (role === "HR") {
    go({ employeeId: employee.id, cycle: key, side: "both" });
  } else {
    go({ employeeId: employee.id, cycle: key, side: target });
  }
}

function stop() {
  if (playing !== null) clearTimeout(playing);
  playing = null;
}

function redraw(focus) {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

function advance(scopeId) {
  const next = scheduler.nextEvent(scopeId);
  if (next === null) {
    message = "No upcoming events for this employee.";
    return false;
  }
  scheduler.advanceTo(next);
  const events = scheduler.notices().filter((n) => n.time === next);
  const recipients = [...new Set(events.map((n) => n.recipient === "self" ? "employee" : n.recipient === "manager" ? "manager" : "HR"))];
  message = "Advanced to " + formatTime(next) + ". " +
    (events.length ? events.length + " simulated notification" + (events.length === 1 ? "" : "s") + " for " + recipients.join(" and ") + "." : "No new notifications.");
  return true;
}

function personId() {
  const role = session.getRole();
  if (role === "Employee") return FIXED_EMPLOYEE_ID;
  if (!selectedId) selectedId = ui.employeeId;
  return selectedId;
}

function reminderText(reminder) {
  const label = (v) => v === "sent" ? "Sent" : v === "stopped" ? "Stopped after submission" : "Pending";
  return "Employee: " + label(reminder.recipients.self) + " · Manager: " + label(reminder.recipients.manager);
}

function timelineCard(r, role) {
  return h("article", { class: "schedule-review", "data-review": r.id, "data-status": r.status },
    h("div", { class: "actions" },
      h("h3", { class: "panel-title" }, r.title),
      h("div", { class: "button-row" },
        r.template ? h("span", { class: "muted template-version" }, "Template v" + r.template.version) : null,
        statusTag(r.status))),
    h("ol", { class: "schedule-timeline" },
      h("li", {}, h("strong", {}, r.opened ? "Opened" : "Opens"), h("span", {}, formatTime(r.opensAt))),
      r.reminders.map((rem) => h("li", {},
        h("strong", {}, rem.hours + "-hour reminder"),
        h("span", {}, formatTime(rem.time)),
        h("span", { class: "muted" }, reminderText(rem)))),
      h("li", {}, h("strong", {}, "Due"), h("span", {}, formatTime(r.dueAt))),
      r.completedAt !== null ? h("li", {}, h("strong", {}, "Completed"), h("span", {}, formatTime(r.completedAt))) : null),
    r.status === "overdue" ? h("p", { class: "callout warn" }, "Overdue. This review stays open until it is submitted to HR.") : null,
    r.opened && r.completedAt === null
      ? h("div", { class: "button-row" },
          role === "Employee"
            ? btn(r.submitted.self ? "View self-review" : "Open self-review", () => openScheduledReview(r.id, "self"), "primary")
            : [
                btn(role === "HR" ? "View review" : "Open review", () => openScheduledReview(r.id), role === "HR" ? "ghost" : "primary",
                  { "aria-label": (role === "HR" ? "View " : "Open ") + r.title + " due " + formatDate(dateOf(r.dueAt)) }),
                role === "Manager" && session.readReview(r.employeeId, draftKey(r.id), "self") === undefined
                  ? btn("Open self-review", () => openScheduledReview(r.id, "self")) : null,
              ])
      : null);
}

function clockCard(id) {
  const p = scheduler.person(id);
  const next = scheduler.nextEvent(id);
  const personNext = next !== null;
  const run = (scope, focus) => {
    stop();
    advance(scope);
    redraw(focus);
  };
  return h("section", { class: "card stack clock-card", "aria-label": "Simulated clock" },
    h("div", { class: "actions" },
      h("div", {},
        h("span", { class: "section-kicker" }, "Simulated clock"),
        h("h2", { id: "sim-clock", class: "screen-title" }, formatTime(scheduler.now()))),
      h("div", { class: "button-row" },
        btn("Skip ahead", () => run(id, "skip-ahead"), "primary", { id: "skip-ahead", disabled: !personNext }),
        btn(playing !== null ? "Stop playback" : "Play next 4 events", () => {
          if (playing !== null) { stop(); redraw("play-schedule"); return; }
          let count = 0;
          const step = () => {
            playing = null;
            const moved = advance(id);
            count++;
            if (moved && count < 4) playing = setTimeout(step, 900);
            redraw("play-schedule");
          };
          step();
        }, "ghost", { id: "play-schedule", disabled: !personNext }),
        btn("Skip ahead 7 days", () => {
          stop();
          scheduler.advanceTo(scheduler.now() + 7 * DAY);
          message = "Advanced 7 days to " + formatTime(scheduler.now()) + ".";
          redraw("skip-week");
        }, "ghost", { id: "skip-week" }),
        roleReset())),
    h("p", { class: "hint" }, "Simulated time only moves when you use these controls. Skip ahead goes to the next review event for " + p.name + "."),
    h("p", { class: message ? "callout success" : "sr-only", role: "status", id: "clock-message" }, message));
}

let resetConfirm = false;
function roleReset() {
  if (session.getRole() !== "HR") return null;
  if (!resetConfirm) return btn("Reset schedule demo", () => { stop(); resetConfirm = true; redraw("cancel-reset"); });
  return h("div", { class: "button-row" },
    btn("Reset schedule and clear scheduled drafts", () => {
      stop();
      resetConfirm = false;
      for (const key of Object.keys(CYCLES)) {
        if (!key.startsWith("schedule:")) continue;
        const c = CYCLES[key];
        for (const side of ["self", "manager", "meeting"]) session.discardReview(c.employeeId, key, side);
        delete CYCLES[key];
      }
      scheduler.reset();
      if (ui.cycle.startsWith("schedule:")) ui.cycle = "annual";
      message = "Schedule reset to the initial synthetic data.";
      redraw("skip-ahead");
    }, "ghost"),
    btn("Cancel", () => { resetConfirm = false; redraw(); }, "ghost", { id: "cancel-reset" }));
}

let showHistory = false;

function employeeRecord(id) {
  const role = session.getRole();
  const p = scheduler.person(id);
  const d = departmentById(p.department);
  const reviews = scheduler.reviews(id);
  const active = reviews.filter((r) => r.status === "open" || r.status === "overdue");
  const upcoming = reviews.filter((r) => r.status === "upcoming").slice(0, 2);
  const completed = reviews.filter((r) => r.completedAt !== null).reverse();

  const form = role === "HR" ? (() => {
    const date = h("input", { type: "date", id: "schedule-start-date", value: p.startDate, min: "1970-01-01", max: "2099-12-31" });
    const cadence = h("select", { id: "schedule-cadence" },
      ["quarterly", "semiannual", "annual"].map((c) => h("option", { value: c, selected: c === p.cadence }, CYCLES[c].name)));
    cadence.value = p.cadence;
    return h("div", { class: "stack-sm" },
      h("div", { class: "schedule-edit" },
        h("div", { class: "field" }, h("label", { for: "schedule-start-date", class: "field-label" }, "Start date"), date),
        h("div", { class: "field" }, h("label", { for: "schedule-cadence", class: "field-label" }, "Review cadence"), cadence),
        btn(p.startDate ? "Save schedule" : "Add start date", () => {
          stop();
          try {
            scheduler.setEmployee(id, { startDate: date.value, cadence: cadence.value }, session.getRole());
            error = "";
            message = "Schedule saved for this visit. Reviews that already opened keep their dates.";
          } catch (e) {
            error = e.message;
            message = "";
          }
          redraw("schedule-start-date");
        }, "primary")),
      h("p", { class: "hint" }, "Changing the start date or cadence reschedules only reviews that have not opened. Kept only while this page is open."),
      error ? h("p", { class: "callout error", role: "alert" }, error) : null);
  })() : null;

  return h("section", { class: "card stack", id: "employee-schedule" },
    h("div", { class: "actions" },
      h("h2", { class: "screen-title", id: "screen-title", tabindex: "-1" }, "Employee review schedule"),
      role === "Employee" ? null : h("div", { class: "schedule-picker" },
        h("label", { for: "schedule-employee", class: "sr-only" }, "Employee"),
        employeeSelect("schedule-employee", employeeById(id), (value) => {
          stop();
          selectedId = value;
          message = "";
          error = "";
          showHistory = false;
          redraw("schedule-employee");
        }, true))),
    h("dl", { class: "meta-list" },
      [["Employee", p.name], ["Department", d.name], ["Manager", d.manager],
        ["Start date", p.startDate ? formatDate(p.startDate) : "Not entered"],
        ["Cadence", CYCLES[p.cadence].name]].map(([k, v]) => h("div", {}, h("dt", {}, k + ":"), h("dd", {}, v)))),
    form,
    h("p", { class: "hint" }, "The introductory review opens 90 days after the start date. Regular reviews are due on each quarter, half-year or yearly anniversary of the start date. Every review opens 14 days before it is due."),
    !p.startDate ? h("p", { class: "callout" }, "No start date has been entered. HR can add one to schedule reviews.") : null,
    h("div", { class: "schedule-review-grid" }, [...active, ...upcoming].map((r) => timelineCard(r, role))),
    completed.length ? h("details", { class: "schedule-history", open: showHistory,
      ontoggle: (e) => { if (e.target.isConnected) showHistory = e.target.open; } },
      h("summary", {}, "Completed reviews · " + completed.length),
      h("div", { class: "schedule-review-grid" }, completed.map((r) => timelineCard(r, role)))) : null);
}

function notifications(id) {
  const role = session.getRole();
  let list = scheduler.notices();
  if (role === "Employee") list = list.filter((n) => n.employeeId === FIXED_EMPLOYEE_ID && n.recipient === "self");
  else if (role === "Manager") list = list.filter((n) => n.recipient === "manager");
  if (noticeFilter === "selected" && role !== "Employee") list = list.filter((n) => n.employeeId === id);

  const filter = role === "Employee" ? null : h("select", {
    id: "notice-filter", "aria-label": "Filter notifications",
    onchange: (e) => { noticeFilter = e.target.value; noticeLimit = 12; redraw("notice-filter"); },
  },
    h("option", { value: "all", selected: noticeFilter === "all" }, "All employees"),
    h("option", { value: "selected", selected: noticeFilter === "selected" }, scheduler.person(id).name + " only"));

  return h("section", { class: "card stack", id: "review-notifications" },
    h("div", { class: "actions" },
      h("div", {},
        h("h2", { class: "panel-title" }, (role === "Employee" ? "My notifications" : role === "Manager" ? "Manager notifications" : "Review notifications") + " · " + list.length),
        h("p", { class: "muted" }, "Simulated, nothing is sent.")),
      filter ? h("div", { class: "schedule-picker" }, filter) : null),
    list.length ? h("ul", { class: "notice-list" }, list.slice(0, noticeLimit).map((n) =>
      h("li", { "data-notice-type": n.type },
        h("div", { class: "actions" },
          h("strong", {}, n.subject),
          h("span", { class: "hint" }, formatTime(n.time))),
        h("p", { class: "muted" }, "To: " + n.to + " (" + (n.recipient === "self" ? "employee" : n.recipient === "manager" ? "manager" : "HR") + ") · " + n.text))))
      : h("p", { class: "muted" }, "No notifications."));
}

function appendMore(section, id) {
  const role = session.getRole();
  const list = scheduler.notices().filter((n) =>
    (role === "Employee" ? n.employeeId === FIXED_EMPLOYEE_ID && n.recipient === "self" :
      role === "Manager" ? n.recipient === "manager" : true) &&
    (noticeFilter !== "selected" || role === "Employee" || n.employeeId === id));
  if (list.length > noticeLimit) section.append(h("div", {}, btn("Show more notifications", () => {
    noticeLimit += 20;
    redraw();
  })));
  return section;
}

export function upcomingOpenings(days = 30) {
  const now = scheduler.now();
  return scheduler.reviews().filter((r) => r.status === "upcoming" && r.opensAt > now && r.opensAt <= now + days * DAY);
}

function upcomingList() {
  const list = upcomingOpenings();
  return h("section", { class: "card stack", id: "upcoming-reviews" },
    h("h2", { class: "panel-title" }, "Upcoming review openings · next 30 days · " + list.length),
    list.length ? h("ul", { class: "notice-list" }, list.map((r) =>
      h("li", { class: "actions" },
        h("div", {},
          h("strong", {}, r.employeeName),
          h("p", { class: "muted" }, departmentById(r.department).name + " · " + r.title)),
        btn("Opens " + formatDate(dateOf(r.opensAt)), () => showReviewView("schedule", r.employeeId), "text-button"))))
      : h("p", { class: "muted" }, "No reviews open in the next 30 days."));
}

function currentView() {
  const role = session.getRole();
  return viewByRole[role] || (role === "HR" && reviewViews.dashboard ? "dashboard" : "review");
}

export function activeReviewView() { return currentView(); }

const original = screens.reviews;
screens.reviews = () => {
  const role = session.getRole();
  const view = currentView();
  const tabs = [
    ...(reviewViews.dashboard && role === "HR" ? [["dashboard", "Reviews dashboard"]] : []),
    ["schedule", "Review schedule"],
    ["review", role === "HR" ? "View reviews" : "Write a review"],
  ];
  const nav = h("nav", { class: "review-subnav", "aria-label": "Review views" },
    tabs.map(([key, label]) => btn(label, () => {
      if (key === "schedule" && !selectedId) selectedId = ui.employeeId;
      showReviewView(key);
    }, "ghost", { id: "review-view-" + key, "aria-current": view === key ? "page" : "false" })));

  let body;
  if (view === "schedule") {
    const id = personId();
    body = h("div", { class: "stack" },
      clockCard(id),
      employeeRecord(id),
      appendMore(notifications(id), id),
      role === "HR" && !reviewViews.dashboard ? upcomingList() : null);
  } else if (view === "dashboard" && role === "HR" && reviewViews.dashboard) {
    body = reviewViews.dashboard();
  } else {
    body = original();
  }
  return h("div", { class: "stack" }, nav, body);
};


// Stop automatic playback when the visitor leaves the schedule.
screens.beforeRender = () => {
  if (ui.tool !== "reviews" || currentView() !== "schedule") stop();
};
