import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleRequest } from "../src/api.js";
import { APP_NAME } from "../public/brand.js";
import { env, allFiles } from "./helpers/assets.js";

const PROD = "https://people.jmottram-ai.com";
const PREVIEW = "https://people-lifecycle-ai-preview.jmottram-ai.workers.dev";
const get = (path = "/", origin = PROD) => handleRequest(new Request(origin + path), env);
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("home page has the demo navigation and the shared header", async () => {
  const res = await get();
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.equal(APP_NAME, "Employee Engagement");
  assert.ok(html.includes("<h1>" + APP_NAME + "</h1>"));
  assert.ok(html.includes("<title>" + APP_NAME + " | Jason Mottram</title>"));
  assert.match(html, /id="tool-panel"[^>]*role="tabpanel"/);
  assert.ok(html.indexOf('id="view-controls"') < html.indexOf('id="kpi-strip"'));
  assert.ok(html.includes("Notes are never saved. Live AI, if you turn it on, sends the text for one answer and keeps nothing."));
  assert.ok(html.includes('property="og:image" content="https://people.jmottram-ai.com/og-preview.png"'));
  assert.doesNotMatch(html, /@@[A-Z_]+@@/);
  const emblem = html.match(/<a class="badge-home site-emblem-link"[^]*?<\/a>/)?.[0] || "";
  assert.match(emblem, /href="https:\/\/jmottram-ai.com"/);
  assert.match(emblem, /src="https:\/\/jmottram-ai.com\/brand\/site-emblem-dark.svg"/);
  assert.match(emblem, /alt="Back to jmottram-ai.com home"/);
  assert.ok(html.indexOf(emblem) < html.indexOf("<h1>"));
  assert.match(html, /Updated Dec 30[^]*How this works[^]*Demo Mode · \$0[^]*>GitHub</);
  assert.ok(html.includes("https://github.com/jmottram-ai/people-lifecycle-ai#how-this-works"));
  assert.ok(html.includes('href="https://github.com/jmottram-ai/people-lifecycle-ai"'));
  assert.equal((html.match(/<div class="kpi[ "]/g) || []).length, 4);
  assert.ok(html.includes("53a13737f1c449678388060961bcebe1"));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)[1]);
  assert.equal(ld.name, APP_NAME);
});

test("suite bar has five items in order, with People current and working handoffs", async () => {
  const html = await (await get()).text();
  const bar = html.match(/<nav class="suite-bar"[^]*?<\/nav>/)[0];
  const labels = [...bar.matchAll(/class="suite-item[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(labels, ["Field Sales", "Service Coordinator", "Inventory", "Engagement", "Marketing"]);
  assert.equal((bar.match(/aria-current="page"/g) || []).length, 1);
  assert.match(bar, /aria-current="page"[^>]*>Engagement</);
  assert.ok(bar.includes('href="https://marketing.jmottram-ai.com/?from=people"'));
  for (const [id, name] of [["map", "Field Sales"], ["field-sales", "Field Sales"], ["triage", "Service Coordinator"], ["inventory", "Parts Inventory & Controls"], ["marketing", "Marketing"]]) {
    const page = await (await get("/?from=" + id)).text();
    assert.ok(page.includes("← Back to " + name), id);
  }
  for (const id of ["people", "unknown", "<script>"]) {
    assert.doesNotMatch(await (await get("/?from=" + encodeURIComponent(id))).text(), /id="suiteHandoff"/);
  }
});

test("security headers, canonical address, robots and sitemap follow the suite pattern", async () => {
  const res = await get();
  const csp = res.headers.get("content-security-policy");
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(read("public/_headers").includes("Content-Security-Policy: " + csp));
  assert.ok(csp.includes("form-action 'none'"));
  assert.equal(res.headers.get("x-robots-tag"), null);
  assert.equal(res.headers.get("cache-control"), "no-store");
  for (const path of ["/", "/robots.txt", "/sitemap.xml", "/styles.css", "/does-not-exist"]) {
    assert.equal((await get(path, PREVIEW)).headers.get("x-robots-tag"), "noindex, follow", path);
  }
  assert.equal((await get("/", PREVIEW)).headers.get("link"), "<" + PROD + '/>; rel="canonical"');
  assert.ok((await (await get("/robots.txt")).text()).includes("Sitemap: " + PROD + "/sitemap.xml"));
  assert.ok((await (await get("/sitemap.xml")).text()).includes("<loc>" + PROD + "/</loc>"));
  assert.equal((await get("/index.html?from=triage")).headers.get("location"), "/?from=triage");
  assert.equal((await get("/favicon.ico")).status, 200);
  assert.equal(await (await handleRequest(new Request(PROD + "/", { method: "HEAD" }), env)).text(), "");
});

test("manifest and home screen icons come through the hub proxy", async () => {
  const manifest = await (await get("/manifest.webmanifest")).json();
  assert.equal(manifest.name, APP_NAME);
  assert.equal(manifest.short_name, "Engagement");
  assert.equal(manifest.display, "browser");
  for (const path of ["/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"]) {
    const calls = [];
    const hub = async (url) => {
      calls.push(url);
      return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
    };
    const res = await handleRequest(new Request(PROD + path + "?src=https://example.com"), env, hub);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.ok(calls[0].startsWith("https://jmottram-ai.com/brand/home-icon-"));
    const missing = await handleRequest(new Request(PROD + path), env, async () => new Response("", { status: 404 }));
    assert.equal(missing.status, 502);
  }
  const files = await allFiles();
  assert.deepEqual(files.filter((f) => /\.(svg|png|ico|jpe?g|webp|gif)$/i.test(f)).sort(), ["public/favicon-16x16.png", "public/favicon-32x32.png", "public/favicon.ico", "public/favicon.svg", "public/og-preview.png"], "only the shared emblem favicons and the social preview are committed");
});

test("shared styles use CSS variables defined once in the root", () => {
  const css = read("public/styles.css");
  const root = css.match(/:root\{([^}]*)\}/)[1];
  assert.ok(root.includes("--bg:#0a1120"));
  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const m of css.matchAll(/var\((--[\w-]+)([,)])/g)) {
    if (m[2] === ")") assert.ok(defined.has(m[1]), "undefined " + m[1]);
  }
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
});
