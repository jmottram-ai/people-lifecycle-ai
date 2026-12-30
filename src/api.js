// Read-only hosting for the static UI. Reviews and coaching stay in the browser.
import { HOME_ICON_SOURCES, serveHomeIcon } from "./home-icons.js";
import { handleAssist } from "./assist.js";
import { renderHome } from "./suite.js";
import { APP_NAME, HOME_SCREEN_NAME, CANONICAL_ORIGIN } from "../public/brand.js";

export const CSP = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://jmottram-ai.com; connect-src 'self' https://cloudflareinsights.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const SITEMAP_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>' + CANONICAL_ORIGIN + '/</loc>\n  </url>\n</urlset>\n';
const ROBOTS_TXT = "User-agent: *\nAllow: /\nSitemap: " + CANONICAL_ORIGIN + "/sitemap.xml\n";


export const MANIFEST = JSON.stringify({
  name: APP_NAME,
  short_name: HOME_SCREEN_NAME,
  start_url: "/",
  scope: "/",
  display: "browser",
  theme_color: "#0a1120",
  background_color: "#0a1120",
  icons: [
    { src: "/icon-192.png?v=ae618ac2fb01", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png?v=b567028a37b0", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-maskable-512.png?v=dda8edbd80b0", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 2) + "\n";

const FAVICON_TYPES = new Map([
  ["/favicon.ico", "image/vnd.microsoft.icon"],
  ["/favicon.svg", "image/svg+xml"],
  ["/favicon-16x16.png", "image/png"],
  ["/favicon-32x32.png", "image/png"],
]);
function withFaviconType(res, pathname) {
  const type = FAVICON_TYPES.get(pathname);
  if (!type || !(res.ok || res.status === 304)) return res;
  const headers = new Headers(res.headers);
  headers.set("content-type", type);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
export function isWorkersDevHost(hostname) {
  return hostname.toLowerCase().endsWith(".workers.dev");
}

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store", ...extra },
});

// Send the stylesheet with the page and discover the module graph in parallel.
// Only public application assets are held here, never review or coaching data.
let preparedAssets = null;

function prepareAssets(html, env, url) {
  if (!preparedAssets) {
    preparedAssets = (async () => {
      const load = async (file) => {
        const res = await env.ASSETS.fetch(new Request(new URL(file, url), { method: "GET" }));
        if (res.status !== 200) throw new Error("Asset unavailable: " + file);
        return res.text();
      };
      const cssPromise = load("/styles.css").catch(() => null);
      const modules = new Set();
      const entry = html.match(/<script type="module" src="(\/[a-z0-9-]+\.js)"><\/script>/);
      async function visit(file) {
        if (modules.has(file)) return;
        modules.add(file);
        const code = await load(file);
        const deps = [];
        const re = /^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?["']\.\/([a-z0-9-]+\.js)["'];?/gm;
        for (const m of code.matchAll(re)) deps.push("/" + m[1]);
        await Promise.all(deps.map(visit));
      }
      const modulesPromise = entry ? visit(entry[1]).then(() => [...modules]).catch(() => null) : Promise.resolve(null);
      const [css, files] = await Promise.all([cssPromise, modulesPromise]);
      if (css === null || files === null) preparedAssets = null;
      return { css, files };
    })();
  }
  return preparedAssets;
}

async function optimizeHome(html, env, url) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (local) preparedAssets = null;
  const { css, files } = await prepareAssets(html, env, url);
  if (css !== null) {
    // Keep the original stylesheet rules in the same order while avoiding a render-blocking request.
    const compact = css.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
    html = html.replace('<link rel="stylesheet" href="/styles.css" />', () => "<style>" + compact.replace(/<\/style/gi, "<\\/style") + "</style>");
  }
  if (files) {
    const links = files.map((file) => '  <link rel="modulepreload" href="' + file + '" />').join("\n");
    html = html.replace("</head>", () => links + "\n</head>");
  }
  return html;
}

async function route(request, env, fetchImpl, url) {
  const path = url.pathname;
  if (path === "/api/assist" && request.method === "POST") return handleAssist(request, fetchImpl || fetch);
  if (request.method !== "GET" && request.method !== "HEAD") {
    // Refuse without reading the body. Only the optional stateless /api/assist endpoint accepts POST.
    return json({ error: { code: "method_not_allowed", message: "This demo does not accept or save records." } }, 405, { allow: "GET, HEAD" });
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol === "http:" && !local) {
    const target = new URL(request.url);
    target.protocol = "https:";
    return new Response(null, { status: 301, headers: { location: target.toString() } });
  }
  if (path === "/index.html") {
    return new Response(null, { status: 301, headers: { location: "/" + url.search, "cache-control": "public, max-age=3600" } });
  }
  if (HOME_ICON_SOURCES.has(path)) return serveHomeIcon(request, url, env, fetchImpl || fetch);
  if (path === "/manifest.webmanifest") {
    return new Response(MANIFEST, { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
  }
  if (path === "/sitemap.xml") {
    return new Response(SITEMAP_XML, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
  }
  if (path === "/robots.txt") {
    return new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
  }
  if (path === "/api/health") {
    return json({ ok: true, service: "people-lifecycle-ai", defaultMode: "demo" });
  }
  if (path.startsWith("/api/")) {
    return json({ error: { code: "not_found", message: "API endpoint not found." } }, 404);
  }
  if (env?.ASSETS?.fetch) {
    if (path === "/") {
      const asset = await env.ASSETS.fetch(new Request(new URL("/", url), { method: "GET" }));
      if (asset.status !== 200) return asset;
      const headers = new Headers(asset.headers);
      headers.set("content-type", "text/html; charset=utf-8");
      headers.set("cache-control", "no-store");
      headers.delete("etag");
      headers.delete("content-length");
      headers.delete("content-encoding");
      const html = renderHome(await asset.text(), url);
      return new Response(await optimizeHome(html, env, url), { status: 200, headers });
    }
    return withFaviconType(await env.ASSETS.fetch(request), path);
  }
  return new Response("Not Found", { status: 404 });
}

export async function handleRequest(request, env, fetchImpl = fetch) {
  const url = new URL(request.url);
  const res = await route(request, env, fetchImpl, url);
  const headers = new Headers(res.headers);
  headers.delete("set-" + "coo" + "kie");
  headers.set("content-security-policy", CSP);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "DENY");
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  if (isWorkersDevHost(url.hostname)) {
    headers.set("x-robots-tag", "noindex, follow");
    if (url.pathname === "/" || url.pathname === "/index.html") {
      headers.set("link", "<" + CANONICAL_ORIGIN + '/>; rel="canonical"');
    }
  }
  if (request.method === "HEAD" && res.body) {
    await res.body.cancel().catch(() => undefined);
    return new Response(null, { status: res.status, statusText: res.statusText, headers });
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
