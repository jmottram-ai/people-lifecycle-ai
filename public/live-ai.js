import { session } from "./app.js";
import { h } from "./dom.js";
import { scrubPii } from "./scrub.js";
import { ROSTER, DEPARTMENTS } from "./data.js";

let settings = { enabled: false, provider: "openai", key: "", model: "" };
const pending = new Set();
let generation = 0;

const button = (label, onclick, cls = "ghost", attrs = {}) =>
  h("button", { type: "button", class: cls, onclick, ...attrs }, label);

function scrub(text) {
  let out = scrubPii(text).text;
  const names = new Set();
  for (const e of ROSTER) { names.add(e.name); if (e.firstName) names.add(e.firstName); }
  for (const d of DEPARTMENTS) { names.add(d.manager); names.add(d.manager.split(" ")[0]); }
  for (const name of [...names].filter(Boolean).sort((a, b) => b.length - a.length)) {
    const escaped = Array.from(name, (ch) => /[A-Za-z0-9 ]/.test(ch) ? ch : "\\" + ch).join("");
    out = out.replace(new RegExp("\\b" + escaped + "\\b", "g"), "[employee]");
    out = out.replace(new RegExp("\\b" + escaped + "\\b", "gi"), "[employee]");
  }
  return out;
}

export function isLiveAi() { return settings.enabled; }

export async function requestLive(task, text) {
  const controller = new AbortController();
  pending.add(controller);
  try {
    const response = await fetch("/api/assist", {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: settings.provider,
        apiKey: settings.key,
        model: settings.model,
        task,
        text: scrub(text).slice(0, 16000),
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Live AI unavailable");
    const data = await response.json();
    if (typeof data.text !== "string" || !data.text.trim()) throw new Error("Live AI unavailable");
    return data.text;
  } finally {
    pending.delete(controller);
  }
}

// Adds an advisory live answer beside an existing Demo Mode result.
export function showAssist(container, task, text, demo) {
  const tokens = showAssist.tokens;
  const token = {};
  tokens.set(container, token);
  const startGeneration = generation;
  if (!settings.enabled) {
    container.replaceChildren(demo);
    return;
  }
  container.replaceChildren(h("div", { class: "stack-sm" },
    demo,
    h("p", { class: "hint", role: "status" }, "Getting a Live AI suggestion…")));
  requestLive(task, text).then((answer) => {
    if (tokens.get(container) !== token || startGeneration !== generation) return;
    container.replaceChildren(h("div", { class: "callout stack-sm live-result" },
      h("div", { class: "actions" },
        h("strong", {}, "Live AI"),
        h("span", { class: "hint" }, "Suggestion · review before using")),
      h("p", { class: "wrap-text" }, answer)));
  }).catch(() => {
    if (tokens.get(container) !== token || startGeneration !== generation) return;
    container.replaceChildren(h("div", { class: "stack-sm" },
      h("p", { class: "callout warn", role: "status" }, "Live AI unavailable, showing Demo Mode result."),
      demo));
  });
}
showAssist.tokens = new WeakMap();

export function cancelAssist(container) {
  showAssist.tokens.delete(container);
}

function updateBadge() {
  const badge = document.getElementById("ai-mode");
  if (badge) badge.textContent = settings.enabled ? "Live AI · your key" : "Demo Mode · $0";
}

function clearSettings() {
  settings = { enabled: false, provider: "openai", key: "", model: "" };
  generation++;
  for (const c of pending) c.abort();
  pending.clear();
  updateBadge();
}

const demoButton = h("button", {
  type: "button", id: "ai-mode", class: "badge badge-demo",
  "aria-haspopup": "dialog",
}, "Demo Mode · $0");

const dialog = h("dialog", { id: "ai-dialog", class: "ai-dialog", "aria-labelledby": "ai-dialog-title" });
document.body.append(dialog);
document.querySelector(".badge.badge-demo")?.replaceWith(demoButton);

function closeDialog() {
  dialog.close();
  dialog.replaceChildren();
  demoButton.focus({ preventScroll: true });
}
dialog.addEventListener("close", () => { dialog.replaceChildren(); });

demoButton.addEventListener("click", () => {
  let provider = settings.provider;
  const select = h("select", {
    id: "ai-provider",
    onchange: (e) => {
      provider = e.target.value;
      // A key entered for one provider is not carried over to another provider.
      key.value = "";
    },
  }, [["openai", "OpenAI"], ["anthropic", "Anthropic"], ["xai", "xAI"]].map(([v, label]) =>
    h("option", { value: v, selected: v === provider }, label)));
  const key = h("input", {
    type: "password", id: "ai-key", autocomplete: "off", spellcheck: "false",
    value: settings.key, maxlength: 500, "aria-describedby": "ai-key-help",
  });
  const model = h("input", {
    type: "text", id: "ai-model", autocomplete: "off", value: settings.model,
    maxlength: 100, placeholder: "Use the provider's default model",
  });
  const error = h("p", { class: "field-error", role: "alert", hidden: true });

  dialog.replaceChildren(
    h("h2", { id: "ai-dialog-title", class: "screen-title" }, "Assistance settings"),
    h("p", { class: "muted" }, "Demo Mode is free and sends nothing. Live AI uses your own provider account, which may charge for usage."),
    h("p", {}, "Notes are never saved. Live AI, if you turn it on, sends the text for one answer and keeps nothing."),
    h("div", { class: "field" }, h("label", { for: "ai-provider", class: "field-label" }, "Provider"), select),
    h("div", { class: "field" },
      h("label", { for: "ai-key", class: "field-label" }, "API key"),
      key,
      h("span", { class: "hint", id: "ai-key-help" }, "Kept in memory only. Sent for each check you request and cleared when you turn Live AI off or leave this page.")),
    h("div", { class: "field" }, h("label", { for: "ai-model", class: "field-label" }, "Model (optional)"), model),
    error,
    h("div", { class: "button-row" },
      button("Use Live AI", () => {
        const value = key.value.trim();
        if (value.length < 12) {
          error.hidden = false;
          error.textContent = "Enter an API key to use Live AI.";
          key.focus();
          return;
        }
        generation++;
        for (const c of pending) c.abort();
        settings = { enabled: true, provider, key: value, model: model.value.trim() };
        updateBadge();
        closeDialog();
      }, "primary", { id: "ai-enable" }),
      button("Use Demo Mode", () => { clearSettings(); closeDialog(); }, "ghost", { id: "ai-disable" }),
      button("Cancel", closeDialog, "text-button")));
  dialog.showModal();
});

session.onReviewChange((event) => {
  if (event.type === "cleared") {
    clearSettings();
    if (dialog.open) dialog.close();
  }
});
