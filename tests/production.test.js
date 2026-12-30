import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleRequest } from "../src/api.js";
import { env } from "./helpers/assets.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const config = JSON.parse(read("wrangler.jsonc").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n"));

test("production uses the People custom domain without preview-only settings", () => {
  assert.equal(config.name, "people-lifecycle-ai");
  assert.equal(config.account_id, "67f02f64e0b2fb8fb6db621a859ef931");
  assert.deepEqual(config.routes, [{ pattern: "people.jmottram-ai.com", custom_domain: true }]);
  assert.equal((config.compatibility_flags || []).includes("global_fetch_strictly_public"), false);
  assert.equal(config.vars?.HOME_ICON_ORIGIN, undefined);
  assert.equal(config.vars?.HOME_ICONS_SOURCE, undefined);
  assert.equal(config.env.preview.name, "people-lifecycle-ai-preview");
  assert.equal(config.env.preview.routes, undefined);
  assert.deepEqual(config.env.preview.compatibility_flags, ["global_fetch_strictly_public"]);
  assert.equal(config.env.preview.vars.HOME_ICON_ORIGIN, "https://visual-jmottram-ai-hub.jmottram-ai.workers.dev");
});

test("production page and preview share canonical metadata and update note", async () => {
  for (const origin of ["https://people.jmottram-ai.com", "https://people-lifecycle-ai-preview.jmottram-ai.workers.dev"]) {
    const res = await handleRequest(new Request(origin + "/"), env);
    const html = await res.text();
    assert.ok(html.includes('<link rel="canonical" href="https://people.jmottram-ai.com/" />'));
    assert.ok(html.includes('<meta property="og:url" content="https://people.jmottram-ai.com/" />'));
    assert.ok(html.includes("https://github.com/jmottram-ai/people-lifecycle-ai#how-this-works"));
    assert.match(html, /Updated Dec 30/);
    assert.doesNotMatch(html, /Updated Jan 3/);
    assert.equal(res.headers.get("content-security-policy").includes("default-src 'self'"), true);
  }
});
