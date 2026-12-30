// Memory-only state for reviews and coaching.
// Each page load creates its own session. Nothing is written to the browser profile,
// the URL, history.state, the Worker or any other server.

export const DELIVERY = Object.freeze({
  hr: "To HR",
  hrAndEmployee: "To HR and employee",
});

export function createMemorySession() {
  const drafts = new Map();
  const inbox = [];
  let role = "Manager";
  let sequence = 0;

  function checkKind(kind) {
    if (kind !== "review" && kind !== "coaching") throw new Error("Unknown record type.");
  }

  function saveDraft(kind, value) {
    checkKind(kind);
    drafts.set(kind, structuredClone(value));
  }

  function readDraft(kind) {
    checkKind(kind);
    return drafts.has(kind) ? structuredClone(drafts.get(kind)) : undefined;
  }

  function discardDraft(kind) {
    checkKind(kind);
    drafts.delete(kind);
  }

  /**
   * Records a simulated delivery. buildPdf receives the final content and receipt details
   * and must return the finished PDF before the inbox or the draft changes.
   */
  function submit(kind, { sendToEmployee = false, buildPdf } = {}) {
    checkKind(kind);
    if (!drafts.has(kind)) throw new Error("No draft to submit.");
    if (typeof buildPdf !== "function") throw new Error("A PDF builder is required.");
    const content = structuredClone(drafts.get(kind));
    if (kind === "review" && !(content?.selfComplete && content?.managerComplete)) {
      throw new Error("Complete both the self-review and the manager review before submitting.");
    }
    const receipt = "HR-2027-" + String(sequence + 1).padStart(4, "0");
    const timestamp = new Date().toISOString();
    const delivery = sendToEmployee ? DELIVERY.hrAndEmployee : DELIVERY.hr;
    const pdf = buildPdf({ receipt, timestamp, kind, delivery, content: structuredClone(content) });
    if (!pdf || typeof pdf.then === "function") throw new Error("The PDF builder must return a finished PDF.");

    const entry = {
      receipt,
      timestamp,
      kind,
      employee: content?.employee ?? null,
      delivery,
      audit: "Final document delivered to HR records (stand-in) · browser session only · form cleared",
      content,
      pdf,
    };
    inbox.push(entry);
    sequence += 1;
    drafts.delete(kind);
    return {
      receipt,
      timestamp,
      delivery,
      confirmation: "Sent to HR records (stand-in). Receipt " + receipt + ".",
      employeeCopy: sendToEmployee ? structuredClone(entry) : null,
    };
  }

  function readInbox() {
    return structuredClone(inbox);
  }

  function getRole() {
    return role;
  }

  // Changing role only changes which screens are offered; drafts stay in memory.
  function setRole(next) {
    if (!["Employee", "Manager", "HR"].includes(next)) throw new Error("Unknown role.");
    role = next;
  }

  function clearAll() {
    drafts.clear();
    inbox.length = 0;
    sequence = 0;
    role = "Manager";
  }

  return { saveDraft, readDraft, discardDraft, submit, readInbox, getRole, setRole, clearAll };
}
