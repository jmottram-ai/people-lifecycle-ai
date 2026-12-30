import { session, screens, render } from "./app.js";
import { h } from "./dom.js";
import { departmentById, formatDate } from "./data.js";
import { scheduler, dateOf, formatTime } from "./schedule.js";
import { reviewDashboard } from "./dashboard-model.js";
import { btn } from "./reviews.js";
import { activeReviewView, reviewViews, showReviewView, statusTag } from "./schedule-view.js";

let filter = "open";
let limit = 10;

function redraw() {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

export function dashboardTiles() {
  const d = reviewDashboard(scheduler);
  return [
    ["Reviews open now", String(d.company.open), h("span", { class: d.company.overdue ? "dashboard-alert" : "" },
      d.company.overdue + " overdue")],
    ["Completed in " + d.year, d.company.completedEmployees + " of " + d.company.employees,
      d.company.completionRate + "% of employees"],
    ["Opening in next 30 days", String(d.company.upcoming), "Upcoming reviews"],
    ["Completed on time", d.company.onTimeRate === null ? "–" : d.company.onTimeRate + "%",
      "Target " + d.target + "% · " + d.company.late + " late"],
  ];
}

function bar(group, target) {
  const fill = h("div", { class: "department-fill" + (group.completionRate < target ? " below" : "") });
  fill.style.width = group.completionRate + "%";
  const line = h("div", { class: "department-target" });
  line.style.left = target + "%";
  return h("div", {
    class: "department-bar", role: "img",
    "aria-label": group.name + ": " + group.completionRate + "% completion; target " + target + "%",
  }, fill, line);
}

function dashboard() {
  const d = reviewDashboard(scheduler);
  const labels = [
    ["open", "Open now"],
    ["overdue", "Overdue"],
    ["completed", "Completed reviews in " + d.year],
    ["upcoming", "Opening in next 30 days"],
  ];
  const list = d.lists[filter];

  return h("div", { class: "stack review-screen", id: "hr-dashboard" },
    h("section", { class: "card stack" },
      h("div", { class: "actions" },
        h("div", {},
          h("h2", { id: "screen-title", tabindex: "-1", class: "screen-title" }, "HR reviews dashboard"),
          h("p", { class: "muted lead" }, "Northvale Works · " + d.company.employees + " synthetic employees · Simulated clock: " + formatTime(d.now))),
        btn("Open review schedule", () => showReviewView("schedule"))),
      h("div", { class: "actions" },
        h("h3", { class: "panel-title" }, "Department completion · " + d.year),
        h("div", { class: "button-row hint dashboard-legend" },
          h("span", {}, h("i", { class: "legend-fill" }), "Employees with a completed review"),
          h("span", {}, h("i", { class: "legend-target" }), "Target " + d.target + "%"))),
      h("p", { class: "hint" }, "Lowest completion first. Completion counts each employee once if at least one review was completed this year. On-time rate = reviews completed on time this year ÷ (reviews completed this year + reviews currently overdue)."),
      h("div", { class: "department-list" }, d.groups.map((g, i) =>
        h("article", { class: "department-row" + (i === 0 && g.belowTarget ? " lowest" : ""), "data-group": g.name },
          h("div", { class: "department-name" },
            h("strong", {}, g.name),
            h("span", { class: "muted" }, g.employees + " employees" + (g.combined ? " · combined group" : "")),
            i === 0 && g.belowTarget ? h("span", { class: "tag-gap fit" }, "Lowest completion") : null),
          h("div", { class: "department-progress" },
            h("div", { class: "actions" },
              h("strong", {}, g.completionRate + "%"),
              h("span", { class: "muted" }, g.completedEmployees + " of " + g.employees + " completed")),
            bar(g, d.target)),
          h("div", { class: "department-timing" },
            h("span", {}, h("strong", {}, String(g.onTime)), " on time · ", h("strong", {}, String(g.late)), " late"),
            h("span", { class: "muted" }, "On-time rate: " + (g.onTimeRate === null ? "–" : g.onTimeRate + "%")),
            h("span", { class: g.belowTarget ? "tag-gap fit" : "tag-done fit" },
              g.belowTarget ? "Below target" : "Meets target")),
          g.prompt ? h("p", { class: "department-prompt" }, h("strong", {}, "Coaching prompt: "), g.prompt) : null))),
      h("p", { class: "hint" }, "Marketing and Administration are combined because each department has fewer than 5 people. Open reviews include overdue reviews, which remain open until submitted.")),

    h("section", { class: "card stack", id: "dashboard-list" },
      h("h3", { class: "panel-title" }, "Review list"),
      h("div", { class: "button-row", role: "group", "aria-label": "Filter review list" },
        labels.map(([key, label]) => btn(label + " · " + d.lists[key].length, () => {
          filter = key;
          limit = 10;
          redraw();
          document.getElementById("dashboard-filter-" + key)?.focus({ preventScroll: true });
        }, "ghost", { id: "dashboard-filter-" + key, "aria-pressed": String(filter === key), class: filter === key ? "ghost active" : "ghost" }))),
      list.length ? h("table", { class: "people-table dashboard-table", role: "table" },
        h("thead", { role: "rowgroup" }, h("tr", { role: "row" },
          ["Employee", "Review", "Dates", "Status"].map((name) => h("th", { scope: "col", role: "columnheader" }, name)))),
        h("tbody", { role: "rowgroup" }, list.slice(0, limit).map((r) =>
          h("tr", { role: "row" },
            h("td", { role: "cell", "data-label": "Employee" },
              btn(r.employeeName, () => showReviewView("schedule", r.employeeId), "text-button"),
              h("div", { class: "hint" }, departmentById(r.department).name)),
            h("td", { role: "cell", "data-label": "Review" }, r.title),
            h("td", { role: "cell", "data-label": "Dates" },
              (r.status === "upcoming" ? "Opens " : "Opened ") + formatDate(dateOf(r.opensAt)),
              h("div", { class: "hint" }, r.completedAt !== null
                ? "Completed " + formatDate(dateOf(r.completedAt))
                : "Due " + formatDate(dateOf(r.dueAt)))),
            h("td", { role: "cell", "data-label": "Status" }, statusTag(r.status))))))
        : h("p", { class: "muted" }, "No reviews in this list."),
      list.length > limit ? h("div", {}, btn("Show more", () => { limit += 20; redraw(); })) : null));
}

reviewViews.dashboard = dashboard;
screens.dashboardTiles = () => session.getRole() === "HR" && activeReviewView() === "dashboard" ? dashboardTiles() : null;
