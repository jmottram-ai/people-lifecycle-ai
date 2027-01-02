import { createMemorySession } from "./memory.js";

import { h, segmented } from "./dom.js";
import { CYCLES, EMPLOYEES, FIXED_EMPLOYEE_ID, employeeById } from "./data.js";

// One session per page load. Every review and coaching screen uses this same session.
export const session = createMemorySession();

// Discard memory when leaving, including a page that could be restored from the back/forward cache.
window.addEventListener("pagehide", () => session.clearAll());
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

// Site emblem back-home button: keep sticky offsets in sync, and if the emblem cannot load,
// swap the broken image for its alt text so the link stays a legible button.
const header = document.querySelector("header");
if (header) {
  const sync = () => document.documentElement.style.setProperty("--site-header-h", header.offsetHeight + "px");
  sync();
  if ("ResizeObserver" in window) new ResizeObserver(sync).observe(header);
  else window.addEventListener("resize", sync);
}
const img = document.querySelector("img.site-emblem");
if (img) {
  const fallback = () => {
    const link = img.closest("a.site-emblem-link");
    if (!link || link.classList.contains("site-emblem-fallback")) return;
    const text = document.createElement("span");
    text.className = "site-emblem-fallback-text";
    text.textContent = img.getAttribute("alt") || "";
    img.replaceWith(text);
    link.classList.add("site-emblem-fallback");
  };
  img.addEventListener("error", fallback);
  if (img.complete && img.naturalWidth === 0) fallback();

  // Print uses white backgrounds, so switch to the hub's light-background emblem while printing.
  window.addEventListener("beforeprint", () => {
    if (img.isConnected) img.setAttribute("src", "https://jmottram-ai.com/brand/site-emblem-light.svg");
  });
  window.addEventListener("afterprint", () => {
    if (img.isConnected) img.setAttribute("src", "https://jmottram-ai.com/brand/site-emblem-dark.svg");
  });
}

// ---- Page shell: role, tool tabs and summary tiles ----
const TOOLS = [
  { id: "reviews", label: "Reviews" },
  { id: "coaching", label: "Coaching" },
  { id: "survey", label: "Engagement Survey" },
];

function parseTool(value) {
  return value === "templates" || value === "rollup" || TOOLS.some((t) => t.id === value) ? value : "reviews";
}

export const ui = {
  tool: parseTool(new URLSearchParams(location.search).get("tool")),
  employeeId: EMPLOYEES[0].id,
  cycle: "annual",
};

export function currentEmployee() {
  return employeeById(session.getRole() === "Employee" ? FIXED_EMPLOYEE_ID : ui.employeeId);
}

const content = document.getElementById("tool-panel");
const controls = document.getElementById("view-controls");
const tiles = document.getElementById("kpi-strip");
const bottom = document.getElementById("records");

// Later screens register themselves here without changing navigation.
export const screens = {};
export const records = { render: null };

function tileData() {
  const role = session.getRole();
  if (ui.tool === "templates" && role === "HR") return screens.templateTiles();
  if (ui.tool === "rollup" && role !== "Employee" && screens.rollupTiles) return screens.rollupTiles();
  if (ui.tool === "reviews" && screens.dashboardTiles) {
    const custom = screens.dashboardTiles();
    if (custom) return custom;
  }
  const inbox = role === "Employee" ? [] : session.readInbox();
  if (ui.tool === "coaching") {
    const notes = inbox.filter((e) => e.kind === "coaching");
    return [
      ["Compliments this session", notes.filter((e) => e.content.type === "Compliment").length],
      ["Concerns this session", notes.filter((e) => e.content.type === "Concern").length],
      ["Follow-ups set this session", notes.filter((e) => e.content.followUp).length],
      ["Sent to HR this session", notes.length],
    ];
  }
  if (ui.tool === "survey") {
    return screens.surveyTiles ? screens.surveyTiles() : [
      ["Responses", "44 of 56"], ["Response rate", "79%"], ["Target", "80%"], ["Days left", "5"],
    ];
  }
  const sent = inbox.filter((e) => e.kind === "review").length;
  const templateStats = screens.reviewEstimate?.();
  return [
    ["Review cycle", CYCLES[ui.cycle].tile],
    ["Questions per review", String(templateStats?.count ?? 13)],
    ["Estimated time", templateStats?.estimate ?? "About 15 minutes"],
    role === "Employee"
      ? ["Self-review", (session.readReview(FIXED_EMPLOYEE_ID, ui.cycle, "self")?.complete ? "Complete" : session.readReview(FIXED_EMPLOYEE_ID, ui.cycle, "self") ? "In progress" : "Not started")]
      : ["Sent to HR this session", sent],
  ];
}

export function refreshTiles() {
  tiles.setAttribute("aria-label", ui.tool === "templates" ? "Templates summary" : ui.tool === "rollup" ? "Branch Rollup summary" : TOOLS.find((t) => t.id === ui.tool).label + " summary");
  tiles.replaceChildren(...tileData().map(([label, value, note], i) =>
    h("div", { class: "kpi" + (i === 3 ? " k-turns" : "") },
      h("div", { class: "label" }, label), h("div", { class: "value" }, String(value)),
      note === undefined ? null : h("div", { class: "sub2 dashboard-note" }, note))));
}

export function setTool(tool) {
  ui.tool = parseTool(tool);
  const params = new URLSearchParams(location.search);
  // Keep only navigation parameters.
  const next = new URLSearchParams();
  if (params.has("from")) next.set("from", params.get("from"));
  next.set("tool", ui.tool);
  history.replaceState(null, "", location.pathname + "?" + next.toString());
  render();
  document.getElementById("tab-" + ui.tool)?.focus({ preventScroll: true });
}

export function render() {
  screens.beforeRender?.();
  const role = session.getRole();
  if (ui.tool === "templates" && role !== "HR") ui.tool = "reviews";
  if (ui.tool === "rollup" && role === "Employee") ui.tool = "reviews";
  const available = [
    ...TOOLS,
    ...(role !== "Employee" && screens.rollup ? [{ id: "rollup", label: "Branch Rollup" }] : []),
    ...(role === "HR" && screens.templates ? [{ id: "templates", label: "Templates" }] : []),
  ];
  controls.replaceChildren(
    h("div", { class: "role-switch" },
      h("span", { class: "lbl", id: "role-label" }, "View as"),
      segmented("View as", ["Employee", "Manager", "HR"].map((r) => [r, r]), role, (next) => {
        session.setRole(next);
        render();
        controls.querySelector(`[data-role-switch] [data-value="${next}"]`)?.focus({ preventScroll: true });
      }, { "data-role-switch": "true" }),
      role === "Employee" ? h("span", { class: "muted role-context" }, employeeById(FIXED_EMPLOYEE_ID).name + " · Operations") : null,
      role === "HR" ? h("span", { class: "muted role-context" }, "Reviews are view only") : null,
    ),
    h("div", {
      class: "tool-tabs", role: "tablist", "aria-label": "Tools",
      onkeydown: (e) => {
        const i = available.findIndex((t) => t.id === ui.tool);
        let n = null;
        if (e.key === "ArrowRight") n = (i + 1) % available.length;
        if (e.key === "ArrowLeft") n = (i - 1 + available.length) % available.length;
        if (e.key === "Home") n = 0;
        if (e.key === "End") n = available.length - 1;
        if (n !== null) { e.preventDefault(); setTool(available[n].id); }
      },
    }, available.map((t) => h("button", {
      type: "button", role: "tab", id: "tab-" + t.id,
      "aria-selected": String(ui.tool === t.id),
      "aria-controls": "tool-panel",
      tabindex: ui.tool === t.id ? "0" : "-1",
      onclick: () => setTool(t.id),
    }, t.label))),
  );
  refreshTiles();
  content.setAttribute("aria-labelledby", "tab-" + ui.tool);
  const screen = screens[ui.tool];
  const label = available.find((t) => t.id === ui.tool)?.label ?? "Reviews";
  content.replaceChildren(screen ? screen() : h("section", { class: "card" },
    h("div", { class: "card-head" }, h("h2", {}, label)),
    h("p", { class: "muted" }, label + " is coming soon.")));
  bottom.replaceChildren(...(records.render ? [records.render()].filter(Boolean) : []));
}

render();
