import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allFiles } from "./helpers/assets.js";

// Fragments keep this public test file itself clean.
const j = (...p) => p.join("");
const patterns = [
  j("brook", "s"), j("\b", "bb", "s\b"), j("jackson", "ville"), j("flori", "da"),
  j("\b", "hva", "c\b"), j("\b", "me", "p\b"), j("building ", "solutions"),
  j("found", "ry"), j("f\.", "o\.", "g"), j("\b", "ap", "ex\b"),
  j("ama", "zon"), j("verk", "nav"),
].map((p) => new RegExp(p, "i"));

test("firewall: repository contents and file names contain no excluded terms", async () => {
  const hits = [];
  for (const f of await allFiles()) {
    const text = f + "\n" + (f.endsWith(".png") ? "" : readFileSync(new URL("../" + f, import.meta.url), "utf8"));
    for (const re of patterns) if (re.test(text)) hits.push(f + " matches " + re.source);
  }
  assert.deepEqual(hits, []);
});
