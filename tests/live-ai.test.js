import { test } from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/api.js";
import { env } from "./helpers/assets.js";
import { useBrowser, openPage, browserAvailable, relevantErrors } from "./helpers/browser.js";

useBrowser();
const KEY = "synthetic-test-key-123456";
function request(body, origin = "https://people.jmottram-ai.com") {
  return new Request("https://people.jmottram-ai.com/api/assist", {
    method: "POST",
    headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });
}

test("Live AI forwards only scrubbed text to the chosen provider and returns no key", async () => {
  for (const [provider, host] of [["openai", "api.openai.com"], ["anthropic", "api.anthropic.com"], ["xai", "api.x.ai"]]) {
    const calls = [];
    const res = await handleRequest(request({
      provider, task: "tone", apiKey: KEY,
      text: "Jordan Pike sent an update. Contact jordan@example.com or 555-123-4567.",
    }), env, async (url, options) => {
      calls.push({ url, options });
      const answer = "Describe the specific update. " + KEY;
      return Response.json(provider === "anthropic"
        ? { content: [{ type: "text", text: answer }] }
        : { choices: [{ message: { content: answer } }] });
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0].url).host, host);
    const sent = calls[0].options.body;
    assert.doesNotMatch(sent, /Jordan|jordan@example.com|555-123-4567/);
    assert.equal(sent.includes(KEY), false);
    const output = await res.text();
    assert.equal(output.includes(KEY), false);
    assert.match(output, /Describe the specific update/);
  }
});

test("Live AI rejects cross-origin, malformed and oversized requests without calling a provider", async () => {
  const never = async () => { throw new Error("must not call"); };
  const body = { provider: "openai", task: "goal", apiKey: KEY, text: "Write a weekly update." };
  assert.equal((await handleRequest(request(body, "https://example.com"), env, never)).status, 403);
  assert.equal((await handleRequest(request(body, null), env, never)).status, 403);
  assert.equal((await handleRequest(request({ ...body, provider: "https://example.com" }), env, never)).status, 400);
  assert.equal((await handleRequest(request({ ...body, text: "x".repeat(16001) }), env, never)).status, 400);
  assert.equal((await handleRequest(request({ ...body, text: "x".repeat(31000) }), env, never)).status, 413);
  const failed = await handleRequest(request(body), env, async () => { throw new Error("provider error " + KEY); });
  assert.equal(failed.status, 502);
  assert.equal((await failed.text()).includes(KEY), false);
});

test("browser: Live AI is optional, remembers no key after reload, and falls back to Demo Mode", async (t) => {
  if (!browserAvailable()) return t.skip("Chrome is not installed");
  const b = await openPage();
  try {
    const { page } = b;
    let failLive = false;
    const calls = [];
    await page.route("**/api/assist", async (route) => {
      calls.push(route.request().postDataJSON());
      if (failLive) await route.fulfill({ status: 502, contentType: "application/json", body: "{}" });
      else await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "Synthetic live suggestion." }) });
    });

    await page.click("#tab-coaching");
    await page.fill("#coaching-notes", "Jordan Pike always sends updates. Email jordan@example.com.");
    await page.click("#coaching-check-tone");
    assert.match(await page.locator("#coaching-tone").innerText(), /Demo Mode tone check/);
    assert.equal(calls.length, 0);

    await page.click("#ai-mode");
    await page.selectOption("#ai-provider", "anthropic");
    await page.fill("#ai-key", KEY);
    await page.click("#ai-enable");
    assert.match(await page.locator("#ai-mode").innerText(), /Live AI/);

    await page.click("#coaching-check-tone");
    await page.getByText("Synthetic live suggestion.").waitFor();
    assert.equal(calls[0].provider, "anthropic");
    assert.equal(calls[0].task, "tone");
    assert.doesNotMatch(calls[0].text, /Jordan|jordan@example.com/);
    assert.match(await page.locator("#coaching-tone").innerText(), /Suggestion · review before using/);

    failLive = true;
    await page.click("#coaching-check-tone");
    await page.getByText("Live AI unavailable, showing Demo Mode result.").waitFor();
    assert.match(await page.locator("#coaching-tone").innerText(), /Demo Mode tone check/);

    failLive = false;
    await page.click("#tab-reviews");
    await page.getByRole("button", { name: "Load sample completed review" }).click();
    await page.click("#comparison-summarize");
    await page.locator("#comparison-assist").getByText("Synthetic live suggestion.").waitFor();
    assert.equal(calls.at(-1).task, "comparison");

    assert.deepEqual(await page.evaluate(() => window.__storageAccess), []);
    assert.deepEqual(await b.context.cookies(), []);
    assert.equal((await page.evaluate(() => location.href)).includes(KEY), false);

    await page.reload();
    await page.waitForSelector("#tool-panel > *");
    assert.equal(await page.locator("#ai-mode").innerText(), "Demo Mode · $0");
    await page.click("#ai-mode");
    assert.equal(await page.inputValue("#ai-key"), "");

    assert.deepEqual(relevantErrors(b.errors).filter((e) => !e.includes("502")), []);
  } finally {
    await b.close();
  }
});
