// Memory-only Manager Action Plans store and deterministic Demo Mode suggestion helper.
// No browser storage, no server persistence, and deterministic suggestions.

export const ACTION_STATUSES = Object.freeze(["Open", "In Progress", "Done"]);

export const OWNER_ROLES = Object.freeze([
  "Branch Manager",
  "Operations Manager",
  "Customer Care Manager",
  "Finance Manager",
  "Technology Manager",
  "HR Partner",
]);

function stableHash(input) {
  let h = 2166136261;
  const text = String(input || "");
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const DEMO_SUGGESTIONS = Object.freeze({
  "Cross-team response speed": {
    title: "Set a 24-hour cross-team request SLA and review open handoffs in Tuesday branch standups.",
    ownerRole: "Operations Manager",
    targetDate: "2027-02-05",
  },
  "Career growth & development": {
    title: "Schedule 30-minute skill-path check-ins with each lead and document one training milestone per quarter.",
    ownerRole: "Branch Manager",
    targetDate: "2027-02-19",
  },
  "Follow-through on past survey feedback": {
    title: "Publish a one-page monthly 'You said, we did' update in branch huddles covering two closed actions.",
    ownerRole: "HR Partner",
    targetDate: "2027-02-12",
  },
  "Tools & resources to do the job": {
    title: "Audit top three daily workflow bottlenecks with frontline leads and resolve quick-win tool gaps within 30 days.",
    ownerRole: "Technology Manager",
    targetDate: "2027-02-14",
  },
  "Manager feedback & support": {
    title: "Run biweekly 15-minute coaching check-ins using observable examples and document one agreed next step.",
    ownerRole: "Branch Manager",
    targetDate: "2027-02-08",
  },
  "Recognition for strong work": {
    title: "Open weekly shift meetings with two specific peer or manager shout-outs tied to customer outcomes.",
    ownerRole: "Customer Care Manager",
    targetDate: "2027-02-05",
  },
  "Cross-shift handoff clarity": {
    title: "Introduce a 5-point shift handoff board covering open orders, escalations, and parts holds at every shift change.",
    ownerRole: "Operations Manager",
    targetDate: "2027-02-10",
  },
  "Escalation follow-through on urgent tickets": {
    title: "Review unresolved customer escalations over 48 hours each morning and assign a single named owner before noon.",
    ownerRole: "Customer Care Manager",
    targetDate: "2027-02-06",
  },
  "Month-end close checklist consistency": {
    title: "Standardize a shared close-week checklist with daily reconciliation sign-offs to cut last-day rework.",
    ownerRole: "Finance Manager",
    targetDate: "2027-02-20",
  },
  "Release documentation & peer walkthroughs": {
    title: "Require a short peer walkthrough and 3-bullet operational runbook before every production change.",
    ownerRole: "Technology Manager",
    targetDate: "2027-02-18",
  },
  "New-hire 90-day check-in cadence": {
    title: "Schedule 30-, 60-, and 90-day coaching check-ins at onboarding so new hires get early clarity and feedback.",
    ownerRole: "HR Partner",
    targetDate: "2027-02-15",
  },
});

const FALLBACK_TEMPLATES = Object.freeze([
  (label) => "Hold a 20-minute branch working session on '" + label + "', pick two concrete fixes, and review progress in 30 days.",
  (label) => "Assign a weekly check-in owner for '" + label + "', track one visible bottleneck, and share the outcome at the next team huddle.",
  (label) => "Document one repeatable standard for '" + label + "' with frontline leads and verify adoption during biweekly coaching.",
]);

export function suggestActionPlan({ sourceKind = "Survey theme", sourceLabel = "", ownerRole = "" } = {}) {
  const cleanLabel = String(sourceLabel || "").trim() || "Team engagement focus";
  const preset = DEMO_SUGGESTIONS[cleanLabel];
  if (preset) {
    return {
      title: preset.title,
      sourceKind,
      sourceLabel: cleanLabel,
      ownerRole: OWNER_ROLES.includes(ownerRole) ? ownerRole : preset.ownerRole,
      targetDate: preset.targetDate,
      mode: "demo",
    };
  }
  const h = stableHash(sourceKind + ":" + cleanLabel);
  const template = FALLBACK_TEMPLATES[h % FALLBACK_TEMPLATES.length];
  const role = OWNER_ROLES.includes(ownerRole) ? ownerRole : OWNER_ROLES[h % OWNER_ROLES.length];
  const day = String(10 + (h % 18)).padStart(2, "0");
  return {
    title: template(cleanLabel),
    sourceKind,
    sourceLabel: cleanLabel,
    ownerRole: role,
    targetDate: "2027-02-" + day,
    mode: "demo",
  };
}

function initialItems() {
  return [
    {
      id: "act-1",
      title: "Standardize cross-team escalation SLA and weekly handoff check",
      sourceKind: "Survey theme",
      sourceLabel: "Cross-team response speed",
      ownerRole: "Operations Manager",
      targetDate: "2027-01-29",
      status: "In Progress",
    },
    {
      id: "act-2",
      title: "Run 15-minute biweekly coaching huddles for new hires in first 90 days",
      sourceKind: "Coaching trend",
      sourceLabel: "New-hire 90-day check-in cadence",
      ownerRole: "Branch Manager",
      targetDate: "2027-02-12",
      status: "Open",
    },
  ];
}

export function createActionPlanStore() {
  let items = initialItems();
  let seq = items.length;

  function list(statusFilter = "All") {
    const copy = items.map((x) => ({ ...x }));
    return statusFilter && statusFilter !== "All" ? copy.filter((x) => x.status === statusFilter) : copy;
  }

  function add({ title, sourceKind = "Survey theme", sourceLabel, ownerRole = "Branch Manager", targetDate = "2027-02-15", status = "Open" }) {
    const cleanTitle = String(title || "").trim();
    const cleanSource = String(sourceLabel || "").trim();
    if (!cleanTitle) throw new Error("Enter an action title or plan.");
    if (!cleanSource) throw new Error("Select or enter a linked survey theme or coaching trend.");
    if (!ACTION_STATUSES.includes(status)) throw new Error("Choose a valid action status.");
    seq += 1;
    const item = {
      id: "act-" + seq,
      title: cleanTitle.slice(0, 280),
      sourceKind: sourceKind === "Coaching trend" ? "Coaching trend" : "Survey theme",
      sourceLabel: cleanSource.slice(0, 140),
      ownerRole: OWNER_ROLES.includes(ownerRole) ? ownerRole : "Branch Manager",
      targetDate: /^d{4}-d{2}-d{2}$/.test(String(targetDate || "")) ? targetDate : "2027-02-15",
      status,
    };
    items.unshift(item);
    return { ...item };
  }

  function setStatus(id, nextStatus) {
    if (!ACTION_STATUSES.includes(nextStatus)) throw new Error("Choose a valid action status.");
    const item = items.find((x) => x.id === id);
    if (!item) throw new Error("Unknown action item.");
    item.status = nextStatus;
    return { ...item };
  }

  function cycleStatus(id) {
    const item = items.find((x) => x.id === id);
    if (!item) throw new Error("Unknown action item.");
    const idx = ACTION_STATUSES.indexOf(item.status);
    item.status = ACTION_STATUSES[(idx + 1) % ACTION_STATUSES.length];
    return { ...item };
  }

  function counts() {
    return {
      total: items.length,
      open: items.filter((x) => x.status === "Open").length,
      inProgress: items.filter((x) => x.status === "In Progress").length,
      done: items.filter((x) => x.status === "Done").length,
    };
  }

  function reset() {
    items = initialItems();
    seq = items.length;
  }

  return { list, add, setStatus, cycleStatus, counts, reset };
}

export const actionPlans = createActionPlanStore();
