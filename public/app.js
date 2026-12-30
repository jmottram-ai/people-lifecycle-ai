import { createMemorySession } from "./memory.js";

// One session per page load. Future review and coaching screens use this same session.
export const session = createMemorySession();

// Discard memory when leaving, including a page that could be restored from the back/forward cache.
window.addEventListener("pagehide", () => session.clearAll());
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

// Site emblem back-home button: keep sticky offsets in sync, and if the emblem cannot load,
// swap the broken image for its alt text so the link stays a legible button.
const header = document.querySelector("header");
if (header) {
  const sync = () => document.documentElement.style.setProperty("--site-header-h", header.offsetHeight + "px");
  sync();
  if ("ResizeObserver" in window) new ResizeObserver(sync).observe(header);
  else window.addEventListener("resize", sync);
}
const img = document.querySelector("img.site-emblem");
if (img) {
  const fallback = () => {
    const link = img.closest("a.site-emblem-link");
    if (!link || link.classList.contains("site-emblem-fallback")) return;
    const text = document.createElement("span");
    text.className = "site-emblem-fallback-text";
    text.textContent = img.getAttribute("alt") || "";
    img.replaceWith(text);
    link.classList.add("site-emblem-fallback");
  };
  img.addEventListener("error", fallback);
  if (img.complete && img.naturalWidth === 0) fallback();

  // Print uses white backgrounds, so switch to the hub's light-background emblem while printing.
  window.addEventListener("beforeprint", () => {
    if (img.isConnected) img.setAttribute("src", "https://jmottram-ai.com/brand/site-emblem-light.svg");
  });
  window.addEventListener("afterprint", () => {
    if (img.isConnected) img.setAttribute("src", "https://jmottram-ai.com/brand/site-emblem-dark.svg");
  });
}
