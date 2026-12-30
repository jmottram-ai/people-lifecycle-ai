import { session, records, render, refreshTiles } from "./app.js";
import { h } from "./dom.js";
import { FIXED_EMPLOYEE_ID } from "./data.js";
import { DELIVERY } from "./memory.js";
import { formatTimestamp } from "./pdf.js";

let inboxOpen = false;
let opened = null;
let latest = null;
const button = (label, onclick, cls = "ghost", attrs = {}) =>
  h("button", { type: "button", class: cls, onclick, ...attrs }, label);

export const documentType = (entry) => entry.kind === "review" ? "Review" : "Coaching record";

export function downloadPdf(receipt) {
  const entry = session.readInbox().find((e) => e.receipt === receipt);
  if (!entry) return;
  const role = session.getRole();
  if (role === "Employee" && !employeeVisible(entry)) return;
  const blob = new Blob([entry.pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: entry.receipt + "-" + (entry.kind === "review" ? "review" : "coaching") + ".pdf" });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function employeeVisible(entry) {
  return entry.delivery === DELIVERY.hrAndEmployee && entry.content.employeeId === FIXED_EMPLOYEE_ID;
}

function cellContent(cell) {
  const parts = Array.isArray(cell) ? cell : [{ text: cell }];
  return parts.map((part) => part.text === ""
    ? h("br")
    : h(part.bold ? "strong" : "p", { class: "doc-part wrap-text" }, part.text));
}

export function documentView(doc) {
  return h("div", { class: "document-view" },
    h("div", { class: "actions" }, h("h3", { class: "panel-title" }, doc.title), h("span", { class: "tag-info" }, "SYNTHETIC DEMO")),
    doc.blocks.map((block) => {
      if (block.type === "heading") return h("h3", { class: "summary-section" }, block.text);
      if (block.type === "text") return h("div", { class: "doc-text" },
        block.label ? h("strong", {}, block.label) : null,
        h("p", { class: "wrap-text" }, block.text || "Not provided"));
      const cols = block.columns;
      return h("table", { class: "people-table document-table", role: "table" },
        h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, cols.map((c) => h("th", { role: "columnheader", scope: "col" }, c.label)))),
        h("tbody", { role: "rowgroup" }, block.rows.map((row) =>
          h("tr", { role: "row", class: row.highlight ? "gap-row" : "" },
            row.cells.map((cell, i) => h("td", { role: "cell", "data-label": cols[i].label }, cellContent(cell)))))));
    }));
}

export function simulatedCopy(entry, onClose) {
  return h("section", { class: "card stack employee-copy", id: "employee-copy", "aria-labelledby": "employee-copy-title" },
    h("div", { class: "actions" },
      h("div", {},
        h("h2", { id: "employee-copy-title", tabindex: "-1", class: "screen-title" }, "Simulated employee copy"),
        h("p", { class: "muted" }, "Simulated · nothing was emailed")),
      h("div", { class: "button-row" },
        button("Download PDF", () => downloadPdf(entry.receipt)),
        onClose ? button("Close employee copy", onClose) : null)),
    documentView(entry.content.document));
}

export function confirmSubmission(result) {
  latest = { receipt: result.receipt, showCopy: Boolean(result.employeeCopy) };
  opened = null;
  refreshTiles();
}

export function renderReceipt(kind = "review") {
  if (!latest) return null;
  const role = session.getRole();
  if (role === "Employee") return null;
  const entry = session.readInbox().find((e) => e.receipt === latest.receipt);
  if (!entry || entry.kind !== kind) return null;
  return h("div", { class: "stack receipt-area", id: "submission-receipt" },
    h("div", { class: "callout success receipt" },
      h("div", {},
        h("p", { role: "status" }, h("strong", { id: "receipt-title", tabindex: "-1" },
          "Sent to HR records (stand-in). Receipt " + entry.receipt + ".")),
        h("p", { class: "receipt-meta" }, entry.employee + " · " + documentType(entry) + " · " + entry.delivery +
          " · " + formatTimestamp(entry.timestamp))),
      h("div", { class: "button-row" },
        button("Download PDF", () => downloadPdf(entry.receipt), "primary", { "aria-label": "Download PDF " + entry.receipt }),
        button("View", () => openRecord(entry.receipt), "ghost", { "aria-label": "View " + entry.receipt }),
        button("Dismiss", () => { latest = null; render(); document.getElementById("screen-title")?.focus(); }, "text-button", { "aria-label": "Dismiss receipt" }))),
    latest.showCopy ? simulatedCopy(entry, () => {
      latest.showCopy = false;
      render();
      document.getElementById("receipt-title")?.focus();
    }) : null);
}

function openRecord(receipt) {
  opened = receipt;
  inboxOpen = true;
  render();
  const el = document.getElementById("record-view-title");
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "start" });
}

function renderRecords() {
  const role = session.getRole();
  const inbox = session.readInbox();

  if (role === "Employee") {
    const copies = inbox.filter(employeeVisible).reverse();
    if (!copies.length) return null;
    const root = h("div", { class: "stack" });
    const selected = copies.find((e) => e.receipt === opened);
    root.append(h("section", { class: "card stack" },
      h("h2", { class: "panel-title" }, "Your copies"),
      h("p", { class: "muted" }, "Simulated · nothing was emailed"),
      copies.map((e) => h("div", { class: "status-item" },
        h("span", {}, documentType(e) + " · " + e.receipt + " · " + formatTimestamp(e.timestamp)),
        h("div", { class: "button-row" },
          button("View", () => openRecord(e.receipt), "ghost", { "aria-label": "View " + e.receipt }),
          button("Download PDF", () => downloadPdf(e.receipt), "ghost", { "aria-label": "Download PDF " + e.receipt }))))));
    if (selected) {
      root.append(h("div", { class: "stack" },
        h("div", { class: "actions" },
          h("h2", { id: "record-view-title", tabindex: "-1", class: "panel-title" }, "Receipt " + selected.receipt),
          button("Close", closeRecord)),
        simulatedCopy(selected)));
    }
    return root;
  }

  const list = h("div", { class: "inbox-body stack" },
    h("p", { class: "muted" }, "HR records inbox (stand-in). In a real company this is the HR system of record. This demo keeps these receipts only while the page is open and stores nothing on a server."),
    inbox.length ? h("ul", { class: "inbox-list" }, [...inbox].reverse().map((e) =>
      h("li", { class: "inbox-item", "data-receipt": e.receipt },
        h("div", { class: "inbox-info" },
          h("div", { class: "button-row" },
            h("strong", {}, e.receipt),
            h("span", {}, documentType(e)),
            h("strong", {}, e.employee),
            h("span", { class: "tag-info" }, e.delivery)),
          h("div", { class: "muted" }, formatTimestamp(e.timestamp)),
          h("div", { class: "hint" }, e.audit)),
        h("div", { class: "button-row" },
          button("View", () => openRecord(e.receipt), "ghost", { "aria-label": "View " + e.receipt }),
          button("Download PDF", () => downloadPdf(e.receipt), "ghost", { "aria-label": "Download PDF " + e.receipt })))))
      : h("p", { class: "muted" }, "No records sent this session."));

  const details = h("details", { class: "card inbox", id: "hr-inbox", open: inboxOpen },
    h("summary", { id: "hr-inbox-summary" }, "HR records inbox (stand-in) · " + inbox.length),
    list);
  details.addEventListener("toggle", () => {
    if (details.isConnected) inboxOpen = details.open;
  });

  const root = h("div", { class: "stack" });
  const selected = inbox.find((e) => e.receipt === opened);
  if (selected) {
    root.append(h("section", { class: "card stack", id: "record-view" },
      h("div", { class: "actions" },
        h("div", {},
          h("h2", { id: "record-view-title", tabindex: "-1", class: "screen-title" }, "HR record " + selected.receipt),
          h("p", { class: "muted" }, selected.delivery + " · " + formatTimestamp(selected.timestamp))),
        h("div", { class: "button-row" },
          button("Download PDF", () => downloadPdf(selected.receipt), "primary"),
          button("Close", closeRecord))),
      documentView(selected.content.document)));
  }
  root.append(details);
  return root;
}

function closeRecord() {
  const receipt = opened;
  opened = null;
  render();
  const target = [...document.querySelectorAll("#records button")].find((b) => b.getAttribute("aria-label") === "View " + receipt);
  (target || document.getElementById("screen-title"))?.focus();
}

records.render = renderRecords;
