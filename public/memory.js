// Memory-only state for reviews and coaching.
// Each page load creates its own session. Nothing is written to the browser profile,
// the URL, history.state, the Worker or any other server.

export const DELIVERY = Object.freeze({
  hr: "To HR",
  hrAndEmployee: "To HR and employee",
});

const reviewKey = (employeeId, cycle, side) => {
  if (!employeeId || !cycle || !["self", "manager", "meeting"].includes(side)) throw new Error("Unknown review draft.");
  return JSON.stringify(["review", employeeId, cycle, side]);
};
const coachingKey = (employeeId) => JSON.stringify(["coaching", employeeId]);

export function createMemorySession() {
  const drafts = new Map();
  const inbox = [];
  let role = "Manager";
  let sequence = 0;

  const listeners = [];
  const emit = (event) => { for (const listener of listeners) listener(event); };
  const save = (key, value) => drafts.set(key, structuredClone(value));
  const read = (key) => drafts.has(key) ? structuredClone(drafts.get(key)) : undefined;

  function saveReview(employeeId, cycle, side, value) {
    save(reviewKey(employeeId, cycle, side), value);
    if (side !== "meeting") emit({ type: "saved", employeeId, cycle, side, complete: Boolean(value?.complete) });
  }
  function readReview(employeeId, cycle, side) { return read(reviewKey(employeeId, cycle, side)); }
  function discardReview(employeeId, cycle, side) {
    drafts.delete(reviewKey(employeeId, cycle, side));
    if (side !== "meeting") emit({ type: "saved", employeeId, cycle, side, complete: false });
  }

  function coachingDraft(employeeId, ...args) {
    const key = coachingKey(employeeId);
    if (args.length) save(key, args[0]);
    return read(key);
  }

  function record(kind, content, keys, { sendToEmployee = false, buildPdf } = {}) {
    if (typeof buildPdf !== "function") throw new Error("A PDF builder is required.");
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
    for (const key of keys) drafts.delete(key);
    return {
      receipt,
      timestamp,
      delivery,
      confirmation: "Sent to HR records (stand-in). Receipt " + receipt + ".",
      employeeCopy: sendToEmployee ? structuredClone(entry) : null,
    };
  }

  function submitReview(employeeId, cycle, details, options = {}) {
    if (role !== "Manager") throw new Error("Only the Manager view can submit a review.");
    const self = readReview(employeeId, cycle, "self");
    const manager = readReview(employeeId, cycle, "manager");
    if (!self?.complete || !manager?.complete) {
      throw new Error("Complete both the self-review and the manager review before submitting.");
    }
    const meetingNotes = readReview(employeeId, cycle, "meeting") || "";
    const result = record("review", { ...structuredClone(details), self, manager, meetingNotes },
      ["self", "manager", "meeting"].map((side) => reviewKey(employeeId, cycle, side)), options);
    emit({ type: "submitted", employeeId, cycle });
    return result;
  }

  function submitCoaching(employeeId, options = {}) {
    if (role === "Employee") throw new Error("The Employee view cannot submit coaching.");
    const key = coachingKey(employeeId);
    if (!drafts.has(key)) throw new Error("No draft to submit.");
    return record("coaching", read(key), [key], options);
  }

  function readInbox() { return structuredClone(inbox); }
  function getRole() { return role; }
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
    emit({ type: "cleared" });
  }

  return {
    saveReview, readReview, discardReview, submitReview,
    onReviewChange(listener) { listeners.push(listener); },
    saveCoaching: (employeeId, value) => { coachingDraft(employeeId, value); },
    readCoaching: (employeeId) => coachingDraft(employeeId),
    discardCoaching: (employeeId) => { drafts.delete(coachingKey(employeeId)); },
    submitCoaching, readInbox, getRole, setRole, clearAll,
  };
}
