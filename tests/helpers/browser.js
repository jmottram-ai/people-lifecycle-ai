import { before, after } from "node:test";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { handleRequest } from "../../src/api.js";
import { env } from "./assets.js";

const chrome = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));

let server;
let browser;
let base;

export function browserAvailable() {
  return Boolean(browser);
}

export function useBrowser() {
  before(async () => {
    server = createServer(async (req, res) => {
      try {
        const response = await handleRequest(new Request("http://localhost" + req.url, {
          method: req.method,
          headers: req.headers,
        }), env, async () => new Response("", { status: 404 }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = process.env.PEOPLE_BASE_URL || "http://localhost:" + server.address().port;
    if (!chrome) return;
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--disable-gpu"] });
  });
  after(async () => {
    await browser?.close();
    server?.closeAllConnections();
    if (server) await new Promise((resolve) => server.close(resolve));
  });
}

export async function openPage({ width = 1440, height = 900, path = "/", blockExternal = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method(), type: r.resourceType() }));
  if (blockExternal) {
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(base) || url.startsWith("blob:") || url.startsWith("data:")) return route.continue();
      return route.abort();
    });
  }
  await page.addInitScript(() => {
    window.__storageAccess = [];
    const mark = (name) => window.__storageAccess.push(name);
    for (const name of [["local", "Storage"].join(""), ["session", "Storage"].join("")]) {
      const original = Object.getOwnPropertyDescriptor(Window.prototype, name);
      if (original?.get) {
        Object.defineProperty(window, name, {
          configurable: true,
          get() { mark(name); return original.get.call(window); },
        });
      }
    }
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) { mark("idb"); return open.apply(this, args); };
  });
  await page.goto(base + path);
  await page.waitForSelector("#tool-panel > *");
  return {
    page, context, errors, requests, base,
    async close() { await context.close(); },
  };
}

// Emblem and beacon loads are intentionally blocked in local tests.
export function relevantErrors(errors) {
  return errors.filter((e) => !/Failed to load resource: net::ERR_FAILED/.test(e));
}
