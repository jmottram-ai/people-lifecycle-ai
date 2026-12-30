import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
};

export const env = {
  ASSETS: {
    async fetch(request) {
      const url = new URL(request.url);
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (file.split("/").includes("..")) return new Response("Not Found", { status: 404 });
      try {
        const body = await readFile(new URL("../../public/" + file, import.meta.url));
        return new Response(body, { headers: { "content-type": TYPES[extname(file)] || "application/octet-stream" } });
      } catch {
        return new Response("Not Found", { status: 404 });
      }
    },
  },
};

export async function allFiles(dir = new URL("../..", import.meta.url), prefix = "") {
  const { readdir } = await import("node:fs/promises");
  const out = [];
  const skip = new Set(["node_modules", ".git", ".wrangler", "dist"]);
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const rel = prefix + entry.name;
    if (entry.isDirectory()) out.push(...await allFiles(new URL(entry.name + "/", dir), rel + "/"));
    else out.push(rel);
  }
  return out;
}
