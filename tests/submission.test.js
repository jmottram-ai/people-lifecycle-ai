import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";
import { completeReview } from "./helpers/review.js";
import { createMemorySession } from "../public/memory.js";
import { EMPLOYEES } from "../public/data.js";
import { sampleReview } from "../public/review-model.js";
import { reviewDetails, reviewDocument } from "../public/review-document.js";
import { buildPdf } from "../public/pdf.js";

test("PDF contains a valid multipage document and fails without clearing the draft", () => {
  const s = createMemorySession();
  const e = EMPLOYEES[0];
  const self = sampleReview(e, "annual", "self");
  const manager = sampleReview(e, "annual", "manager");
  self.feedback[0] = "Long synthetic feedback (with parentheses) and a backslash. ".repeat(35);
  s.saveReview(e.id, "annual", "self", self);
  assert.throws(() => s.submitReview(e.id, "annual", {}, { buildPdf }), /Complete both/);
  s.saveReview(e.id, "annual", "manager", manager);
  const details = reviewDetails(e, "annual");
  details.document = reviewDocument(details, e, self, manager, "Meeting note");
  s.setRole("HR");
  assert.throws(() => s.submitReview(e.id, "annual", details, { buildPdf }), /Only the Manager/);
  s.setRole("Manager");
  assert.throws(() => s.submitReview(e.id, "annual", details, { buildPdf() { throw new Error("failed"); } }), /failed/);
  assert.ok(s.readReview(e.id, "annual", "self"));
  assert.equal(s.readInbox().length, 0);
  const result = s.submitReview(e.id, "annual", details, { buildPdf });
  assert.equal(result.receipt, "HR-2027-0001");
  assert.equal(result.employeeCopy, null);
  assert.equal(s.readReview(e.id, "annual", "self"), undefined);
  const pdf = Buffer.from(s.readInbox()[0].pdf).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.ok(pdf.trimEnd().endsWith("%%EOF"));
  const count = Number(pdf.match(/\/Count (\d+)/)[1]);
  assert.ok(count >= 3);
  assert.equal(pdf.match(/\(SYNTHETIC DEMO\) Tj/g).length, count * 2);
  assert.ok(pdf.includes("(Gap of 2) Tj"));
  assert.ok(pdf.includes("Meeting note"));
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), "xref");
  assert.equal(details.document.blocks.filter((b) => b.type === "heading").length, 5);
});

useBrowser();

async function assertNothingStored(b) {
  const state = await b.page.evaluate(async () => {
    const access = [...window.__storageAccess];
    const local = window[["local", "Storage"].join("")];
    const tab = window[["session", "Storage"].join("")];
    const db = await window[["indexed", "DB"].join("")].databases();
    return {
      access,
      local: local.length,
      tab: tab.length,
      db,
      cookies: document[["coo", "kie"].join("")],
      url: location.href,
      history: history.state,
    };
  });
  assert.deepEqual(state.access, []);
  assert.equal(state.local, 0);
  assert.equal(state.tab, 0);
  assert.deepEqual(state.db, []);
  assert.equal(state.cookies, "");
  assert.equal(state.history, null);
  assert.deepEqual(await b.context.cookies(), []);
  return state;
}

test("browser: review submission, PDF download, HR inbox and employee copy leave no stored data or network writes", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage({ width: 1440 });
  try {
    const { page } = b;
    const p = page.locator("#tool-panel");
    await page.waitForLoadState("networkidle");
    const initial = b.requests.length;

    await p.getByRole("button", { name: "Side-by-side", exact: true }).click();
    await p.getByRole("button", { name: "Open side-by-side", exact: true }).click();
    assert.match(await p.innerText(), /Complete both the self-review and the manager review/);
    await p.getByRole("button", { name: "Back to setup" }).click();

    await p.getByRole("button", { name: "Self-review", exact: true }).click();
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    await completeReview(page, "5 · Consistently", "Private synthetic self comment");
    await p.getByRole("button", { name: "Finish self-review" }).click();
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    await completeReview(page, "3 · Usually", "Private synthetic manager comment");
    await p.getByRole("button", { name: "Finish manager review" }).click();
    await p.getByRole("button", { name: "Open side-by-side", exact: true }).click();

    assert.equal(await p.locator("#gap-summary").textContent(), "13 questions differ by 2 or more points.");
    await p.locator("#meeting-notes").fill("Private synthetic meeting note");
    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#review-view-review");
    await p.getByRole("button", { name: "Side-by-side", exact: true }).click();
    await p.getByRole("button", { name: "Open side-by-side", exact: true }).click();
    assert.equal(await p.getByRole("button", { name: /^Submit to HR/ }).count(), 0);
    assert.equal(await p.locator("textarea").count(), 0);
    assert.match(await p.innerText(), /Private synthetic meeting note/);

    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    assert.equal(await p.locator("#meeting-notes").inputValue(), "Private synthetic meeting note");
    await p.getByRole("button", { name: "Submit to HR", exact: true }).click();
    assert.match(await p.innerText(), /Sent to HR records \(stand-in\)\. Receipt HR-2027-0001\./);
    assert.match(await p.innerText(), /Self-review: not started/);
    assert.match(await p.innerText(), /Manager review: not started/);
    assert.equal(await page.locator("#employee-copy").count(), 0);
    assert.equal(await page.locator("#hr-inbox").evaluate((e) => e.open), false);

    await page.locator('[data-role-switch] [data-value="Employee"]').click();
    assert.equal(await page.locator("#hr-inbox").count(), 0);
    assert.doesNotMatch(await page.locator("body").innerText(), /Private synthetic manager comment|HR-2027-0001/);

    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    await p.getByRole("button", { name: "Load sample completed review" }).click();
    await p.getByRole("button", { name: "Submit to HR and send to employee" }).click();
    assert.match(await page.locator("#employee-copy").innerText(), /Simulated · nothing was emailed/);
    assert.match(await page.locator("#employee-copy").innerText(), /Jordan Pike/);

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#employee-copy").getByRole("button", { name: "Download PDF" }).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), "HR-2027-0002-review.pdf");
    const bytes = readFileSync(await download.path());
    assert.equal(bytes.subarray(0, 8).toString(), "%PDF-1.4");

    await page.locator('[data-role-switch] [data-value="HR"]').click();
    await page.click("#review-view-review");
    await page.locator("#hr-inbox-summary").click();
    assert.equal(await page.locator(".inbox-item").count(), 2);
    await page.locator("#hr-inbox").getByRole("button", { name: "View HR-2027-0001" }).click();
    assert.match(await page.locator("#record-view").innerText(), /Private synthetic manager comment/);
    assert.match(await page.locator("#record-view").innerText(), /Private synthetic meeting note/);

    await page.locator('[data-role-switch] [data-value="Employee"]').click();
    assert.match(await page.locator("#records").innerText(), /HR-2027-0002/);
    assert.doesNotMatch(await page.locator("#records").innerText(), /HR-2027-0001/);

    const state = await assertNothingStored(b);
    assert.doesNotMatch(state.url, /Private|Jordan/i);
    const subsequent = b.requests.slice(initial);
    for (const r of subsequent) {
      assert.equal(r.method, "GET", JSON.stringify(r));
      assert.ok(
        r.url.startsWith("blob:") ||
        r.url.startsWith("https://static.cloudflareinsights.com/") ||
        r.url.startsWith("https://cloudflareinsights.com/") ||
        (r.url.startsWith(b.base) && ["script", "stylesheet", "image", "font", "manifest"].includes(r.type)),
        JSON.stringify(r),
      );
    }
    for (const r of b.requests) {
      assert.doesNotMatch(decodeURIComponent(r.url), /Private synthetic|Private%20synthetic/);
    }

    await page.locator('[data-role-switch] [data-value="Manager"]').click();
    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    assert.match(await page.locator("#hr-inbox-summary").textContent(), /· 0$/);
    assert.match(await p.innerText(), /Self-review: not started/);
    assert.match(await p.innerText(), /Manager review: not started/);
    assert.doesNotMatch(await page.locator("body").innerText(), /HR-2027-0001/);

    await p.getByRole("button", { name: "Manager review", exact: true }).click();
    await p.getByRole("button", { name: "Start review", exact: true }).click();
    await p.locator("#review-comment").fill("Unfinished synthetic draft");
    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    assert.match(await p.innerText(), /Manager review: not started/);
    assert.doesNotMatch(await page.locator("body").innerText(), /Unfinished synthetic draft/);
    await assertNothingStored(b);
    assert.deepEqual(relevantErrors(b.errors), []);
  } finally {
    await b.close();
  }
});
