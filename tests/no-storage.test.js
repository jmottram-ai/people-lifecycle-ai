import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleRequest } from "../src/api.js";
import { createMemorySession } from "../public/memory.js";
import { env, allFiles } from "./helpers/assets.js";

// Split fragments keep the forbidden names themselves out of the repository.
const j = (...parts) => parts.join("");
const FORBIDDEN = [
  j("local", "Storage"), j("session", "Storage"), j("indexed", "DB"), j("cookie"),
  "caches", "CacheStorage", "serviceWorker", "openDatabase", "getDirectory",
  "showSaveFilePicker", "kv_namespaces", "d1_databases", "r2_buckets",
  "durable_objects", "hyperdrive", "queue", "analytics_engine_datasets",
  "sendBeacon",
].map((name) => new RegExp(name, "i"));

function violations(text) {
  return FORBIDDEN.filter((re) => re.test(text)).map((re) => re.source);
}

test("no application file, configuration or rendered page uses persistent storage", async () => {
  const files = (await allFiles()).filter((f) => !f.startsWith("tests/") && f !== "package-lock.json");
  assert.ok(files.includes("wrangler.jsonc"));
  assert.ok(files.includes("public/memory.js"));
  const found = [];
  for (const f of files) {
    const text = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    for (const v of violations(text)) found.push(f + ": " + v);
  }
  const page = await (await handleRequest(new Request("https://people.jmottram-ai.com/"), env)).text();
  for (const v of violations(page)) found.push("rendered page: " + v);
  assert.deepEqual(found, []);
});

test("the storage check detects each forbidden storage mechanism", () => {
  for (const sample of [
    "window." + j("local", "Storage") + ".setItem('a','b')",
    j("session", "Storage"),
    j("indexed", "DB") + ".open('a')",
    "document." + j("cookie") + " = 'a=b'",
    "caches.open('a')",
    '"kv_' + 'namespaces": []',
    '"d1_' + 'databases": []',
  ]) assert.ok(violations(sample).length > 0, sample);
});

test("the Worker has only an asset binding and refuses record submissions unread", async () => {
  // Remove full-line comments before parsing the JSONC configuration.
  const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")
    .split("\n").filter((line) => !line.trim().startsWith("//")).join("\n"));
  assert.equal(config.routes, undefined);
  assert.equal(config.env.preview.routes, undefined);
  assert.equal(config.assets.binding, "ASSETS");

  for (const path of ["/", "/api/reviews", "/api/coaching", "/api/assist", "/index.html"]) {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const request = new Request("https://people.jmottram-ai.com" + path, { method, body: "synthetic" });
      const res = await handleRequest(request, env, () => { throw new Error("unexpected outbound request"); });
      assert.equal(res.status, 405, method + " " + path);
      assert.equal(request.bodyUsed, false);
      assert.equal(res.headers.get("set-cookie"), null);
    }
  }
  const html = await (await handleRequest(new Request("https://people.jmottram-ai.com/"), env)).text();
  assert.equal(html.includes("set-cookie"), false);
});

test("reviews and coaching support both delivery choices entirely in memory", () => {
  for (const kind of ["review", "coaching"]) {
    for (const sendToEmployee of [false, true]) {
      const s = createMemorySession();
      const draft = { employee: "Jordan Pike", selfComplete: true, managerComplete: true, notes: "Synthetic note" };
      s.saveDraft(kind, draft);
      s.setRole("HR");
      assert.deepEqual(s.readDraft(kind), draft);

      let attempted = false;
      assert.throws(() => s.submit(kind, { sendToEmployee, buildPdf() { attempted = true; throw new Error("PDF failed"); } }));
      assert.ok(attempted);
      assert.equal(s.readInbox().length, 0);
      assert.ok(s.readDraft(kind), "a failed PDF keeps the draft");

      const result = s.submit(kind, { sendToEmployee, buildPdf: () => new Uint8Array([1, 2, 3]) });
      assert.equal(result.receipt, "HR-2027-0001");
      assert.equal(result.delivery, sendToEmployee ? "To HR and employee" : "To HR");
      assert.equal(Boolean(result.employeeCopy), sendToEmployee);
      assert.equal(s.readDraft(kind), undefined);
      assert.equal(s.readInbox().length, 1);
      assert.equal(createMemorySession().readInbox().length, 0, "a new page starts empty");
      s.clearAll();
      assert.equal(s.readInbox().length, 0);
    }
  }
  const s = createMemorySession();
  s.saveDraft("review", { selfComplete: true, managerComplete: false });
  assert.throws(() => s.submit("review", { buildPdf: () => new Uint8Array([1]) }));
});
